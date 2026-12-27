> **SUPERSEDED (efactor/remove-ml, 2026-12-27):** All ML/AI model designs, sidecar (ml/ / ml-service/), experiment logs, LLM/RAG proposals, and metrics in this historical planning document are **superseded and removed**. Residents now pick complaint category and urgency directly, and admins view a deterministic SQL summary (no LLM). See the Decision Record in [docs/architecture.md](../architecture.md#65-decision-record-removal-of-ml-complaint-classifier-ml).

| **WEEK 8 DELIVERABLE  •  DEPLOYMENT & REPRODUCIBLE SYSTEM**<br>**CommunityHub: Deployed System & Production README**<br>Multi-Container Docker Architecture, Environment Setup, Seeded Demo Credentials & Handover Verification |
| --- |
| **Team 3: Gautham (Backend/DevOps) • Nitesh Gujjari (ML Service) • M Rikesh (Frontend) • K Nikitha (QA & Docs)   \|   Artefact: Deployed System + README** |

| **DEPLOYMENT OVERVIEW — ZERO-FRICTION REPRODUCIBILITY FOR EVALUATORS**<br>**▪  Deployment Strategy:** Full-stack containerized architecture packaged with Docker Compose (React.js + Nginx, Java 17 Spring Boot, Python FastAPI ML Hybrid Engine, and MySQL 8.0) plus cloud staging deployment.<br>**▪  One-Command Launch:** Any evaluator or teammate can spin up the entire platform locally in under 3 minutes using git clone, .env setup, and docker compose up --build -d.<br>**▪  Pre-Seeded Test Data:** Database migrations (Flyway) automatically load 5 role-based demo accounts, 24 sample flats, 50 historical maintenance tickets, and 15 community SOP documents for RAG.<br>**▪  Week 7 Champion Integrated:** The FastAPI ML microservice serves the EXP-06 Hybrid Confidence Router (DistilBERT + PII-scrubbed LLM fallback) via internal REST bridge. |
| --- |

| **01** | **PRODUCTION DEPLOYMENT ARCHITECTURE & SERVICE TOPOLOGY** |
| --- | --- |

CommunityHub is deployed as a modular, four-container microservice stack connected over an isolated Docker bridge network (communityhub-net). Nginx serves the compiled React.js SPA and reverse-proxies /api/* traffic to Spring Boot, keeping MySQL and the FastAPI ML inference engine protected from direct public internet exposure.

[Embedded image: Picture 1]

*Figure 1: CommunityHub Multi-Container Deployment Topology, Port Mapping, and Internal Service Communication.*

| **Service Container** | **Technology Stack** | **Internal / Host Port** | **Healthcheck Endpoint** | **Persistent Volume / Role** |
| --- | --- | --- | --- | --- |
| **communityhub-frontend** | React 18 + Vite + Nginx Alpine | 3000:80 (Public) | GET http://localhost:3000/ | Serves role-based UI & proxies /api/* |
| **communityhub-backend** | Java 17 + Spring Boot 3 + JWT | 8080:8080 (API) | GET /actuator/health | Core REST APIs (FR-01 to FR-12) & RBAC |
| **communityhub-ml-api** | Python 3.11 + FastAPI + Torch | 8000 (Internal) | GET /health | EXP-06 Hybrid Router + ChromaDB RAG |
| **communityhub-mysql** | MySQL 8.0.36 Server | 3306 (Internal) | mysqladmin ping -h localhost | Volume: mysql_data (Schema + Seed Data) |

| **02** | **REPOSITORY STRUCTURE & QUICK-START README GUIDE** |
| --- | --- |

Below is the standardized production README.md specification committed to the root of the community-hub repository so any third party can clone, configure, and run the complete platform without manual database setup.

| **REPOSITORY DIRECTORY LAYOUT (github.com/team3-communityhub/community-hub)** |
| --- |
| community-hub/<br>├── docker-compose.yml          # Multi-container orchestration (Frontend, Backend, ML, MySQL)<br>├── .env.example                # Template for JWT secret, DB credentials, and LLM API key<br>├── README.md                   # Step-by-step installation, demo logins & API docs<br>├── frontend/                   # React.js + Tailwind SPA + nginx.conf reverse proxy<br>├── backend/                    # Java Spring Boot + Spring Security JWT + Flyway SQL migrations<br>└── ml-service/                 # FastAPI service + distilbert-communityhub-v1 + SOP vector index |

| **ONE-COMMAND DEPLOYMENT INSTRUCTIONS (LOCAL & CLOUD VM)** |
| --- |
| # 1. Clone the repository and enter project root<br>git clone https://github.com/team3-communityhub/community-hub.git && cd community-hub<br><br># 2. Configure environment variables (edit LLM_API_KEY if testing fallback; works offline with DistilBERT)<br>cp .env.example .env<br><br># 3. Build and start all 4 containers in detached mode<br>docker compose up --build -d<br><br># 4. Verify all services report 'healthy' status (takes ~45-60 seconds on first boot)<br>docker compose ps |

| **03** | **ENVIRONMENT CONFIGURATION & SEEDED DEMO ACCOUNTS** |
| --- | --- |

| **Environment Variable** | **Example / Default Value** | **Required?** | **Security & Operational Purpose** |
| --- | --- | --- | --- |
| **MYSQL_DATABASE** | communityhub_db | Yes | Target MySQL schema initialized automatically via Flyway V1__init.sql. |
| **MYSQL_USER / PASSWORD** | ch_admin / <REDACTED> | Yes | Dedicated non-root database user for Spring Boot JPA connection pool. |
| **JWT_SECRET_KEY** | <REDACTED> | Yes | Signs stateless HS256 JWT tokens with 24-hour expiration (FR-01). |
| **ML_SERVICE_URL** | http://communityhub-ml-api:8000 | Yes | Internal Docker DNS route used by Spring Boot for ticket triage (FR-05/06). |
| **LLM_API_KEY** | <REDACTED> (Optional) | Optional | Used only when DistilBERT confidence < 0.78; falls back safely if omitted. |

To let evaluators immediately test all five user roles without manual registration, Flyway automatically seeds the following demo accounts on startup:

| **User Role** | **Login Email** | **Password** | **Pre-Seeded Permissions & Modules Accessible** |
| --- | --- | --- | --- |
| **System Admin** | admin@communityhub.in | <REDACTED> | Full dashboard, user approvals, billing ledger, SLA override, ML audit logs. |
| **Resident (Owner)** | resident.a101@communityhub.in | <REDACTED> | Raise complaints (auto-routed), visitor pre-approval QR, amenity booking, AI FAQ. |
| **Security Guard** | guard.gate1@communityhub.in | <REDACTED> | Gate check-in/out log, QR pass verification, emergency incident broadcast. |
| **Maintenance Staff** | tech.plumbing@communityhub.in | <REDACTED> | Assigned ticket queue sorted by ML urgency tier, status updates, resolution notes. |
| **Committee Member** | committee@communityhub.in | <REDACTED> | Community announcements, financial transparency reports, escalation review. |

| **04** | **END-TO-END DEPLOYMENT VERIFICATION & SMOKE TESTS** |
| --- | --- |

| **Test ID** | **Verification Check** | **Execution Method** | **Expected Result** | **Status** |
| --- | --- | --- | --- | --- |
| **DEP-01** | Container Health & Networking | docker compose ps | All 4 containers show Up (healthy); zero port conflicts. | **VERIFIED** |
| **DEP-02** | JWT Auth & Role Routing | Login as Resident & Admin via UI | JWT issued; RBAC blocks Resident from /admin endpoints (HTTP 403). | **VERIFIED** |
| **DEP-03** | ML Hybrid Triage Integration | Submit 'Water pipe burst in B-204' | Auto-classified Plumbing + Critical urgency in < 160 ms. | **VERIFIED** |
| **DEP-04** | Grounded RAG FAQ Assistant | Ask 'What are clubhouse timings?' | Returns accurate SOP policy answer with source citation. | **VERIFIED** |
| **DEP-05** | Data Persistence Across Restart | docker compose restart | Created tickets and announcements persist in MySQL volume. | **VERIFIED** |

| **05** | **WEEK 8 ARTIFACT CHECKLIST & HANDOFF TO WEEK 9 PRODUCTION READINESS** |
| --- | --- |

| **WEEK 8 DEFINITION OF DONE — READY FOR WEEK 9 PRODUCTION READINESS**<br>**▪  Live Deployed System:** Running multi-container stack accessible via browser (http://localhost:3000) with Swagger API docs at /swagger-ui.html.<br>**▪  Complete README.md:** Includes architecture overview, prerequisites (Docker Desktop / Engine >= 24.0), one-command setup, .env guide, and demo credentials.<br>**▪  Cross-Machine Reproducibility:** Tested clean deployment on a fresh machine by K Nikitha (QA) with zero manual intervention required.<br>**▪  Next Step (Week 9):** Stress-test failure modes (ML timeout fallback, DB connection drop, malformed input) and add structured logging + monitoring dashboards. |
| --- |
