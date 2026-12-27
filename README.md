# Community-hub
Community-hub is an all-in-one smart apartment and residential community management platform built with React ,Java Spring Boot,and MySQL. 
it digitizes visitor approvals, complaint tracking, maintenance billing, amenity bookings, and staff operations with JWT security and deterministic reporting.

# 🏢 CommunityHub – Smart Apartment & Residential Community Management Platform

## 📌 Project Overview

CommunityHub is a smart, all-in-one digital platform designed to simplify and automate the daily operations of apartment communities and residential societies.

Currently, many residential communities depend on WhatsApp groups, phone calls, paper registers, and spreadsheets to manage their daily activities. These traditional methods often result in communication gaps, delayed complaint resolution, visitor management difficulties, maintenance payment tracking issues, and a lack of transparency.

CommunityHub aims to solve these challenges by bringing residents, apartment administrators, security guards, maintenance staff, and committee members together through a centralized digital platform.

The platform provides a structured and secure environment to manage apartment operations, improve communication, automate routine activities, and make residential community management more efficient.

## 🎯 Problem Statement

Traditional apartment management systems lack a centralized platform for handling resident information, visitor entries, maintenance payments, complaints, facility bookings, and staff activities.

This creates operational difficulties for apartment administrators and inconvenience for residents.

CommunityHub addresses these problems by digitizing apartment management processes and providing role-based access to different users.

## 🎯 Main Objectives

- Centralize apartment and residential community management.
- Improve communication between residents and administrators.
- Simplify visitor registration and approval processes.
- Digitize complaint registration and resolution tracking.
- Automate maintenance billing and payment records.
- Manage community facilities and bookings efficiently.
- Improve transparency in apartment financial operations.
- Provide clear complaint tracking and deterministic summary reporting (no ML/LLM).

## 👥 Primary Users

- Apartment Administrators
- Residents (Owners and Tenants)
- Security Guards
- Maintenance Staff
- Apartment Committee Members

## 🚀 Key Features

### 1. Resident Management
Manage apartment details, towers, flats, owners, tenants, family members, and resident information.

### 2. Visitor Management
Allow security guards to register visitors, delivery personnel, and vehicles. Residents can approve or reject visitor requests.

### 3. Complaint Management
Enable residents to raise complaints related to plumbing, electricity, cleaning, lift maintenance, and other issues. Administrators can assign complaints to maintenance staff and monitor their progress.

### 4. Maintenance Management
Generate monthly maintenance bills, track pending payments, maintain payment histories, and generate payment receipts.

### 5. Amenity Booking
Allow residents to reserve shared facilities such as clubhouses, gyms, badminton courts, swimming pools, and community halls.

### 6. Announcements
Allow administrators to publish community notices, meeting updates, emergency announcements, and important information.

### 7. Staff Management
Manage security guards, housekeeping staff, electricians, plumbers, attendance records, and assigned responsibilities.

### 8. Parking Management
Maintain parking slot details, resident vehicle information, visitor parking records, and parking requests.

### 9. Finance Management
Track maintenance collections, apartment income, expenses, vendor payments, and financial reports.

### 10. Document Management
Store and share apartment rules, meeting minutes, notices, and other important community documents.

### 11. Notifications
Provide notifications for visitor approvals, complaint updates, maintenance payments, amenity bookings, and announcements.

### 12. Complaint Summary Reporting (Replaces AI Assistant)
*The earlier AI/ML assistant plan (`FR-12`) was removed on `refactor/remove-ml`.* Residents select a required category and urgency when raising a complaint, admins can change both, and the admin dashboard provides deterministic **Today / This week / This month** counts by category, status, and urgency plus the open issues list (no LLM). See the Decision Record in [docs/architecture.md](docs/architecture.md).

## 👤 User Roles and Responsibilities

| User Role | Responsibilities |
|---|---|
| Admin | Manages the apartment community, residents, staff, finances, and overall operations. |
| Resident | Views bills, raises complaints, approves visitors, books amenities, and receives announcements. |
| Security Guard | Registers visitors, manages entry and exit records, and handles visitor requests. |
| Maintenance Staff | Receives assigned complaints and updates maintenance task progress. |
| Committee Member | Accesses selected financial reports, community information, and management records. |

## 🛠️ Technology Stack

| Component | Technology |
|---|---|
| Frontend | React + Vite + TypeScript + Tailwind CSS (`frontend/`) |
| Backend | Java 21 + Spring Boot (modular monolith, `backend/`) |
| Database | MySQL 8 with Flyway migrations |
| Documentation | Planning, audit, requirements, architecture, Git workflow (`docs/`) |
| Version Control & CI | Git, GitHub, and GitHub Actions (`.github/workflows/ci.yml`) |

## ⚙️ Local Setup

### Prerequisites
- **Java 21** and **Maven 3.9+**
- **Node.js 20+** and **npm**
- **Docker** (with Docker Compose) for MySQL 8 (or local MySQL 8 on Windows)

### 1. Environment Configuration
Copy `.env.example` to `.env` and fill in local-only values (never commit `.env`):
```bash
cp .env.example .env
```

### 2. Start MySQL 8 (Docker Compose)
```bash
docker compose up -d mysql
docker compose ps
```

### 3. Run the Backend (`backend/`)
```bash
cd backend
mvn test                     # runs unit + integration tests against H2 (MySQL mode) + Flyway V1-V4
mvn spring-boot:run          # connects to MySQL 8 using DB_* env vars
```
Endpoints currently implemented:
- `GET /api/v1/health` (public)
- `POST /api/v1/auth/login` (rate-limited, BCrypt timing-equalised)
- `GET /api/v1/auth/me` (authenticated)
- `POST /api/v1/complaints` (`RESIDENT`, required `category` and `urgency`, supports `Idempotency-Key` and multi-flat `flatId` selection)
- `GET /api/v1/complaints` (`ADMIN` community-scoped / `RESIDENT` own flats, paginated & filtered by `status`, `category`, `urgency`)
- `GET /api/v1/complaints/summary` (`ADMIN` community-scoped, deterministic `TODAY`/`WEEK`/`MONTH` counts by category/status/urgency + open issues list)
- `GET /api/v1/complaints/{id}` (`ADMIN` community-scoped / `RESIDENT` own flats; returns `404` for other flats)
- `PATCH /api/v1/complaints/{id}` (`ADMIN`, updates `category`, `urgency`, `status`, `resolutionNotes` with optimistic-lock `version` check)

### Windows Setup (Local MySQL 8, Port `8082`)
If Docker is unavailable on Windows and MySQL 8 is installed locally (`MySQL80` service):

1. **Create `.env` and `frontend/.env.local`** (never commit either file):
   - Copy `.env.example` to `.env`, set local-only passwords, a 256-bit Base64 `JWT_SECRET`, `DEMO_USER_PASSWORD`, `SPRING_PROFILES_ACTIVE=dev`, `SERVER_PORT=8082`, and `CORS_ALLOWED_ORIGINS=http://localhost:5173`.
   - Create `frontend/.env.local` with:
     ```dotenv
     VITE_API_BASE_URL=http://localhost:8082
     ```
   - *(Port `8082` avoids conflicts with services that commonly occupy `8080`/`8081` on Windows, such as Oracle `TNSLSNR` or `PEMHTTPD-x64`.)*

2. **Ensure the `communityhub` database and `communityhub_app` user exist in MySQL 8** (run in PowerShell; reads `DB_PASSWORD` from `.env` and prompts invisibly for the MySQL `root` password):
   ```powershell
   $envLine = Get-Content .\.env -Encoding UTF8 | Where-Object { $_ -match '^DB_PASSWORD=' } | Select-Object -First 1
   $dbPass = $envLine.Substring('DB_PASSWORD='.Length).Trim()
   if ($dbPass.Length -ge 2 -and (($dbPass.StartsWith('"') -and $dbPass.EndsWith('"')) -or ($dbPass.StartsWith("'") -and $dbPass.EndsWith("'")))) {
     $dbPass = $dbPass.Substring(1, $dbPass.Length - 2)
   }
   $esc = $dbPass.Replace('\', '\\').Replace("'", "''")
   $sql = @"
   CREATE DATABASE IF NOT EXISTS communityhub CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   CREATE USER IF NOT EXISTS 'communityhub_app'@'localhost' IDENTIFIED BY '$esc';
   ALTER USER 'communityhub_app'@'localhost' IDENTIFIED BY '$esc';
   CREATE USER IF NOT EXISTS 'communityhub_app'@'127.0.0.1' IDENTIFIED BY '$esc';
   ALTER USER 'communityhub_app'@'127.0.0.1' IDENTIFIED BY '$esc';
   GRANT ALL PRIVILEGES ON communityhub.* TO 'communityhub_app'@'localhost';
   GRANT ALL PRIVILEGES ON communityhub.* TO 'communityhub_app'@'127.0.0.1';
   FLUSH PRIVILEGES;
   "@
   $rootSec = Read-Host -Prompt 'MySQL root password' -AsSecureString
   $rootBstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($rootSec)
   try {
     $env:MYSQL_PWD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($rootBstr)
     $sql | & 'C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe' -h 127.0.0.1 -P 3306 -u root
   } finally {
     [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($rootBstr)
     $env:MYSQL_PWD = $null
     Remove-Variable dbPass, esc, sql, rootSec -ErrorAction SilentlyContinue
   }
   ```

3. **Start the backend with `scripts/run-backend.ps1`** (loads `.env` without printing values and overrides any stale `SERVER_PORT` left in your shell, defaulting to `8082`):
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\run-backend.ps1 -DryRun  # optional check
   powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\run-backend.ps1
   ```
   Health check: `GET http://localhost:8082/api/v1/health` (Flyway `V1`–`V4` and dev-only `@example.test` demo accounts seed automatically when `users` is empty and `DEMO_USER_PASSWORD` is set).

4. **Start the frontend** (in a second terminal):
   ```powershell
   cd frontend
   npm install
   npm run dev
   ```
   Open `http://localhost:5173`. Demo accounts seeded under `SPRING_PROFILES_ACTIVE=dev` use the password from `DEMO_USER_PASSWORD` in `.env`: `resident.a101@example.test`, `resident.b202@example.test`, `admin@example.test`, `guard@example.test`.

### 4. Run the Frontend (`frontend/`)
```bash
cd frontend
npm install
npm run typecheck
npm test
npm run build
npm run dev
```
App URL: `http://localhost:5173`

### Repository Layout & Docs
- `frontend/` — React + Vite + TypeScript + Tailwind SPA (login, resident category/urgency complaint form, admin summary & triage slice)
- `backend/` — Java 21 + Spring Boot modular monolith (`health`, `auth`, `community`, `flat`, `complaint`, `common`; Flyway `V1`–`V4`)
- `scripts/` — local developer helper scripts (`run-backend.ps1`)
- `docs/` — [audit.md](docs/audit.md), [requirements.md](docs/requirements.md), [architecture.md](docs/architecture.md), [git-workflow.md](docs/git-workflow.md), and `docs/plan/`

## ✅ Current Status: Built vs. Still Planned

### Actually Built
- **Repository & CI Scaffold:** `frontend/`, `backend/`, `scripts/`, `docker-compose.yml` (minimal MySQL 8 env), `.gitignore`, `.env.example`, and GitHub Actions (`.github/workflows/ci.yml` with Gitleaks secret scan, H2 + MySQL 8 integration tests, runtime-generated CI secrets, and frontend checks).
- **Database Migrations (Flyway `V1`–`V4`):** `communities`, `users`, `flats`, `user_flats`, `complaints` (with `urgency` and `chk_complaints_urgency` in `V4`), and `idempotency_keys` with `community_id` tenant scoping, unique keys, and `CHECK` constraints.
- **Backend Auth & Complaints Slice (`backend/`):**
  - `GET /api/v1/health` (public)
  - `POST /api/v1/auth/login` (BCrypt timing-equalised, field length limits, in-memory rate limiting) and `GET /api/v1/auth/me`
  - JWT issuer/audience/claim validation (`401` on missing/invalid claims), active-user reload per request, `AuthService` port, default Spring Security generated user excluded
  - `POST /api/v1/complaints` (`RESIDENT`, required `category` excluding `UNCATEGORISED`, required `urgency` in `LOW`/`MEDIUM`/`HIGH`, multi-flat `flatId` selection, `Idempotency-Key` + CORS support)
  - `GET /api/v1/complaints` and `GET /api/v1/complaints/{id}` (`community_id` scoped, `ADMIN` / own-flat `RESIDENT`, `404` for foreign flats, pagination & filters for `status`, `category`, `urgency`)
  - `GET /api/v1/complaints/summary` (`ADMIN`, deterministic `TODAY`/`WEEK`/`MONTH` counts by category/status/urgency + open issues ordered `HIGH → MEDIUM → LOW`; no LLM)
  - `PATCH /api/v1/complaints/{id}` (`ADMIN`, optimistic-lock `version` check, `category`/`urgency`/`status`/`resolutionNotes` updates, status transitions `OPEN → IN_PROGRESS → RESOLVED → CLOSED` + `RESOLVED → IN_PROGRESS`, `null` notes preserved, blank text & reset to `UNCATEGORISED` rejected)
  - Safe `X-Correlation-ID` validation + SLF4J MDC, standardized `ErrorResponse`, and `dev`-only `DevDataSeeder`
- **Frontend Complaints Slice (`frontend/`):** Login view, `fetchMe` session check on app load, resident required category/urgency selectors + multi-flat selector, `Idempotency-Key` retry retention, admin Today/This week/This month summary panel + open issues list, admin urgency/category/status filters and edit drafts, pagination, and `AbortController` stale-request guards.
- **Docs:** `AGENTS.md`, `docs/audit.md`, `docs/requirements.md`, `docs/architecture.md` (includes Decision Record for removing `ml/`), `docs/git-workflow.md`, and `docs/plan/` (ML sections marked superseded).

### Still Planned (Not Yet Built)
- **Auth Hardening:** Refresh tokens, server-side logout/token revocation table, `HttpOnly` cookie session storage, and distributed rate limiting.
- **Core Modules (`FR-01`–`FR-11`):** Towers/flats/residents CRUD (`FR-01`), visitors & approval workflow (`FR-02`), complaint staff assignment/attachments/WebSocket updates (`FR-03`), maintenance billing/payments/receipts (`FR-04`), amenity booking (`FR-05`), announcements (`FR-06`), staff directory/attendance (`FR-07`), parking (`FR-08`), finance ledger (`FR-09`), document management (`FR-10`), and in-app notifications (`FR-11`).
- **Deployment & Verification:** Cloud staging deployment, load testing, and Week 10–12 deliverables.

## 🏗️ System Architecture

CommunityHub uses a **modular monolith** architecture (see [docs/architecture.md](docs/architecture.md)):

1. **Frontend Layer:** React + Vite + TypeScript + Tailwind SPA (`frontend/`) for responsive desktop and mobile browser access.
2. **Backend Layer:** Java 21 + Spring Boot modular monolith (`backend/`, package by feature) handling auth, RBAC, tenant/flat isolation, business logic, deterministic reporting, and REST APIs.
3. **Database Layer:** MySQL 8 with Flyway versioned migrations (`backend/src/main/resources/db/migration/`).
4. **Deployment Layer:** Local MySQL 8 / Docker Compose (`mysql:8.0`) and planned cloud VM / container deployment.

> **Decision note:** The earlier `ml/` FastAPI classifier sidecar was removed on `refactor/remove-ml` in favor of resident-selected category/urgency and a deterministic SQL/Java admin summary (no LLM). See the Decision Record in [docs/architecture.md](docs/architecture.md).

## 🔄 Proposed System Workflow

1. Identify the major problems in traditional apartment management.
2. Analyze user roles and collect functional requirements.
3. Define project objectives, constraints, and success criteria.
4. Define explicit complaint categorization/urgency rules and deterministic reporting.
5. Design the overall application architecture and database schema.
6. Develop backend REST APIs using Spring Boot.
7. Develop the frontend using React.js.
8. Integrate authentication and role-based access control.
9. Implement visitor, complaint, maintenance, and amenity management.
10. Implement deterministic admin summary reporting (replacing the removed ML sidecar).
11. Perform testing, validation, and performance evaluation.
12. Deploy the application and collect user feedback.

## 🤖 ML / AI Removal Decision

CommunityHub originally planned a Python FastAPI + `scikit-learn` sidecar (`ml/`) and future LLM/RAG features. On `refactor/remove-ml` (2026-12-27), the `ml/` service was removed in favor of:

- **Resident-selected `category` (required) and `urgency` (`LOW`, `MEDIUM`, `HIGH`)** when raising a complaint, editable by `ADMIN`.
- **Deterministic admin summary (`GET /api/v1/complaints/summary`)** showing exact SQL counts by category, status, and urgency for Today / This week / This month, plus currently open issues ordered `HIGH → MEDIUM → LOW` (no LLM).

See the full Decision Record in [docs/architecture.md](docs/architecture.md#65-decision-record-removal-of-ml-complaint-classifier-ml). Historical ML plans in `docs/plan/` are marked superseded.

## 🔐 Security and Privacy

- JWT-based authentication.
- Role-based access control.
- Secure password hashing.
- Validation of user inputs.
- Protection of sensitive resident and financial information.
- Restricted access to administrative operations.
- Secure API communication.

## 📅 12-Week Project Roadmap

| Week | Theme | Planned Activities | Required Deliverables |
|---|---|---|---|
| 1 | Kickoff | Understand the program, define the problem, assign team roles, establish Git workflow, and create the repository. | Team charter, problem brief, GitHub repository |
| 2 | Requirements & Metrics | Identify users, define functional and non-functional requirements, business goals, constraints, and success criteria. | Requirements document, success metrics |
| 3 | Data & ML Formulation *(Superseded)* | Original ML formulation and baseline plan — superseded by `refactor/remove-ml` (explicit category/urgency + deterministic summary). | Superseded plan |
| 4 | Architecture & Trade-offs | Design application architecture, database schema, API structure, and compare at least two technical approaches. | Architecture document, trade-off analysis |
| 5 | Vertical Slice | Build an initial end-to-end workflow connecting the React frontend, Spring Boot backend, and MySQL database. | Working vertical slice |
| 6 | Testing & Reproducibility | Implement unit and integration tests, validate APIs, and test authentication (ML experiment logs superseded). | Test reports |
| 7 | Reporting & Refinement | *(Original ML comparison superseded on `refactor/remove-ml`)* — replaced with deterministic Today/Week/Month summary reporting. | Summary API & UI |
| 8 | Deployment | Deploy the frontend and backend, configure the database, and make the application accessible online. | Deployed application, updated README |
| 9 | Production Readiness | Test security, validation, failure scenarios, logging, error handling, and application monitoring. | Failure-mode analysis, monitoring checklist |
| 10 | Feedback & Iteration | Collect feedback from users, identify usability issues, prioritize improvements, and implement changes. | Feedback report, prioritized backlog, improved release |
| 11 | Ownership | Independently manage the application, fix defects, improve documentation, and prepare the final release. | Release candidate, final documentation |
| 12 | Demo & Endline | Demonstrate the application, explain architecture decisions (including ML removal), present testing results, and complete the final evaluation. | Final demo, retrospective, endline submission |

## 👨‍💻 Team Members – Team 3

| Team Member | Role |
|---|---|
| Gautham | Technical Lead / Architect |
| Nitesh Gujjari | ML Lead |
| M Rikesh | Software / Data Engineer |
| K Nikitha | QA / Deployment / Product |

### Team Responsibilities

**Gautham – Technical Lead / Architect**
- Design the overall system architecture.
- Decide technical approaches and application structure.
- Guide backend and frontend integration.
- Review technical implementation.

**Nitesh Gujjari – ML Lead**
- Identify suitable AI/ML use cases.
- Research datasets and AI integration approaches.
- Develop and evaluate AI features.
- Integrate AI capabilities into CommunityHub.

**M Rikesh – Software / Data Engineer**
- Design and manage the MySQL database.
- Develop backend APIs and application modules.
- Handle data processing and backend integration.
- Support frontend-backend communication.

**K Nikitha – QA / Deployment / Product**
- Prepare test cases and validate application features.
- Identify and report software defects.
- Manage deployment activities.
- Collect user feedback and track product improvements.

## 🔮 Future Scope

- Dedicated Android and iOS mobile applications.
- Online maintenance payment integration.
- QR-code-based visitor passes.
- English and Telugu multilingual support.
- Smart notification system.
- Integration with smart gates and IoT devices.
- Support for multiple apartment communities.
- Advanced analytics and automated financial reporting.

## ⚠️ Project Limitations

CommunityHub is intended as a prototype for residential community management.

Payment processing, identity verification, and visitor authorization will require appropriate validation and security measures before real-world deployment.

The platform will not replace physical security procedures or authorized human decision-making.

## 🎯 Expected Project Outcome

CommunityHub aims to deliver a centralized, responsive apartment management platform that simplifies residential operations.

The final prototype will demonstrate how modern web technologies, secure backend services, structured data management, and deterministic reporting can improve communication, transparency, security, and operational efficiency within residential communities.

---

**Project Name:** CommunityHub – Smart Apartment & Residential Community Management Platform

**Team:** Team 3

**Project Category:** Full-Stack Development

**Development Approach:** Agile / Iterative Development

**Project Duration:** 12 Weeks
