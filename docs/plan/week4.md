> **SUPERSEDED (efactor/remove-ml, 2026-12-27):** All ML/AI model designs, sidecar (ml/ / ml-service/), experiment logs, LLM/RAG proposals, and metrics in this historical planning document are **superseded and removed**. Residents now pick complaint category and urgency directly, and admins view a deterministic SQL summary (no LLM). See the Decision Record in [docs/architecture.md](../architecture.md#65-decision-record-removal-of-ml-complaint-classifier-ml).

| **CAPSTONE PROJECT ARTIFACT  •  WEEK 4 DELIVERABLE**<br>**CommunityHub: System Architecture & Trade-Off Analysis**<br>End-to-End Solution Blueprint, Comparative Architecture Decision Matrix, Relational Data Model, API Contracts & Fault-Tolerant AI Orchestration |
| --- |

| **Project / Team** | **Course Milestone** | **Core Tech Stack** | **Primary Goal** |
| --- | --- | --- | --- |
| CommunityHub (Team 3)<br>Gautham, Nitesh, Rikesh, Nikitha | Week 4: Architecture & Trade-offs<br>Required Artifact: Architecture Doc | React.js • Spring Boot • MySQL<br>Python FastAPI • FAISS/LLM | Compare >=2 approaches & lock<br>end-to-end blueprint for Week 5 |

| **SECTION 01  \|  ARCHITECTURAL DRIVERS & SYSTEM CONSTRAINTS**<br>Translating Week 2 Functional Requirements (FR-01 to FR-12) and Week 3 ML Tasks into Concrete Engineering Boundaries |
| --- |

CommunityHub must serve five distinct residential roles—Residents, Admins, Security Guards, Maintenance Staff, and Committee Members—while combining strict transactional workflows (gate passes, double-booking prevention, dues ledgers) with low-latency AI assistance (complaint auto-routing, urgency triage, and grounded policy Q&A).

**Strict ACID Transactional Integrity (FR-04, FR-07, FR-09):** Amenity slot reservations and maintenance invoice payments require atomic database locks so two residents cannot book the same clubhouse slot or double-pay an invoice.

**Sub-Second Core API Latency & Graceful AI Degradation (FR-05, FR-11):** Core REST endpoints must respond under 300 ms (p95). AI classification and RAG Q&A must execute asynchronously or behind a 1.5-second circuit breaker that falls back to deterministic keyword rules if the ML service times out.

**Multi-Role Security & Zero Cross-Flat Leakage (FR-01, FR-12):** Spring Security with stateless JWT tokens enforces role-based access control (RBAC) and flat-level row filtering so residents never view another flat's visitor logs, bills, or private complaints.

**12-Week Capstone Delivery Velocity:** With Week 5 dedicated to building a working end-to-end vertical slice, the architecture must minimize DevOps overhead while keeping Java business logic cleanly decoupled from Python ML libraries.

| **SECTION 02  \|  COMPARATIVE ARCHITECTURE TRADE-OFF ANALYSIS**<br>Evaluating Three Candidate System Designs Against Capstone Constraints, Scalability, and ML Maintainability |
| --- |

To satisfy the Week 4 challenge of comparing at least two architectural approaches before committing to implementation, Team 3 evaluated three distinct system topologies across six weighted engineering criteria:

| **Dimension** | **Approach A: Pure Java Monolith + External LLM API** | **Approach B: Modular Spring Boot + Python AI Sidecar (SELECTED)** | **Approach C: Full Event-Driven Microservices (Kafka + K8s)** |
| --- | --- | --- | --- |
| **Topology Summary** | Single Spring Boot application handles all CRUD modules and calls external LLM HTTP APIs directly inside request threads. | Modular Spring Boot core backend handles auth, RBAC, and MySQL CRUD; dedicated Python FastAPI sidecar runs ML-01/02/03 models. | 7 independent microservices (Auth, Visitor, Ticket, Billing, Amenity, Notify, AI) communicating via Apache Kafka on Kubernetes. |
| **ML & NLP Ecosystem Fit** | Weak. Java lacks native scikit-learn, sentence-transformers, and FAISS tooling; forces heavy reliance on paid external LLM calls. | Optimal. Python FastAPI natively serves our Week 3 TF-IDF + Logistic Regression baseline, embeddings, and local vector search. | Strong ML support, but requires distributed model registries and complex Kafka consumer offset management. |
| **Transactional Consistency** | High. Single MySQL database with local @Transactional ACID guarantees across all modules. | High. Spring Boot retains a single MySQL 8.0 source of truth for all transactional writes; AI sidecar is stateless/read-only. | Complex. Requires Saga patterns and eventual consistency across separate per-service databases. |
| **Fault Isolation & Latency** | Risky. Slow LLM API responses block Java Tomcat worker threads unless complex async pools are manually tuned. | High. Circuit breaker isolates AI sidecar; if Python service spikes >1.5s, Spring Boot falls back immediately to keyword rules. | Very High, but network hops and broker serialization add baseline latency overhead. |
| **12-Week Team Velocity** | Fastest initial setup (1 repo, 1 runtime), but slows down in Weeks 6–7 during ML experimentation. | High velocity. Rikesh & Gautham build Spring Boot/React while Nitesh iterates on Python ML models independently. | Low velocity for a 4-person student team; 40%+ of sprint time lost to Docker networking, Kafka, and K8s YAML. |
| **Hosting & Cost Footprint** | Low cost, single JVM container + MySQL. | Low cost. Runs cleanly via Docker Compose (React + Spring Boot + FastAPI + MySQL) on a single cloud VM. | High memory/CPU overhead (>8 GB RAM minimum for Kafka + K8s control plane + 7 JVMs). |

| **Evaluation Criterion** | **Weight** | **Approach A (Monolith)** | **Approach B (Hybrid Sidecar)** | **Approach C (Microservices)** |
| --- | --- | --- | --- | --- |
| **12-Week Development Velocity** | 25% | 9.2  (2.30) | 8.4  (2.10) | 4.0  (1.00) |
| **ACID Transactional Integrity** | 20% | 8.8  (1.76) | 9.4  (1.88) | 6.8  (1.36) |
| **ML / RAG Agility & Reproducibility** | 20% | 4.5  (0.90) | 9.2  (1.84) | 9.0  (1.80) |
| **Fault Tolerance & Graceful Fallback** | 15% | 5.2  (0.78) | 9.1  (1.37) | 7.5  (1.13) |
| **Modularity & Scalability** | 10% | 5.5  (0.55) | 8.5  (0.85) | 9.6  (0.96) |
| **Operational & Deployment Simplicity** | 10% | 9.5  (0.95) | 8.0  (0.80) | 3.8  (0.38) |
| **WEIGHTED TOTAL SCORE** | 100% | 7.24 / 10 | 8.84 / 10  (WINNER) | 6.63 / 10 |

[Embedded image: Picture 1]

*Figure 1: Multi-criteria architectural scoring comparing Pure Monolith, Hybrid Modular + AI Sidecar (Selected), and Full Microservices.*

| **ARCHITECTURAL DECISION RECORD (ADR-001): WHY APPROACH B WINS FOR TEAM 3**<br>Approach B (Modular Spring Boot Core + Python FastAPI AI Sidecar) achieves the highest weighted score (8.84/10). It preserves single-database ACID guarantees for resident billing and amenity reservations while enabling Nitesh (ML Lead) to build, test, and swap scikit-learn and FAISS RAG pipelines in Python without touching Java business code. Furthermore, a Resilience4j circuit breaker guarantees that CommunityHub remains 100% functional even if the AI sidecar restarts or experiences latency spikes. |
| --- |

| **SECTION 03  \|  END-TO-END SOLUTION BLUEPRINT (APPROACH B)**<br>Four-Tier Hybrid Topology Connecting React.js, Spring Boot, Python FastAPI AI Sidecar, and MySQL 8.0 |
| --- |

[Embedded image: Picture 2]

*Figure 2: CommunityHub 4-Tier Hybrid Architecture showing synchronous core REST flows, asynchronous ML triage, and security boundaries.*

**Core Runtime Workflows —** Key End-to-End Request Lifecycles:

**Workflow 1 — AI-Assisted Complaint Submission (FR-05 & FR-06):** Resident submits a ticket via React -> Spring Boot persists the raw ticket in MySQL (status: OPEN) and sends text to FastAPI (/predict/ticket) -> FastAPI returns predicted category, urgency, confidence score, and top-3 keywords -> If confidence >= 0.70, Spring Boot auto-assigns the department queue and sets SLA deadline; if < 0.70 or timeout > 1.5s, ticket routes to Admin manual triage.

**Workflow 2 — Visitor Gate Pass Verification (FR-03):** Resident generates a time-bound 6-digit OTP/QR token stored in MySQL -> Security Guard scans or enters token on Gate Tablet UI -> Spring Security verifies guard JWT + token expiry + flat validity -> Atomic update logs entry_at timestamp and triggers resident notification.

**Workflow 3 — Grounded Community Policy Q&A (FR-11 & FR-12):** Resident asks a bylaw/amenity question -> Spring Boot strips resident PII and forwards query + role scope to FastAPI (/rag/ask) -> FastAPI retrieves top-3 chunks from approved community PDFs in FAISS and generates an answer with exact section citations -> If similarity < 0.65, returns safe refusal directing user to Management Office.

| **SECTION 04  \|  RELATIONAL DATA MODEL & CORE REST API CONTRACTS**<br>Normalized MySQL 8.0 InnoDB Schema and Standardized JSON Endpoints Ready for Week 5 Vertical Slice |
| --- |

[Embedded image: Picture 3]

*Figure 3: Core MySQL 8.0 relational schema with foreign-key constraints, composite unique slot locks, and ML audit logging.*

| **Method & Endpoint** | **Service** | **Allowed Roles** | **Core Logic & Safeguards** | **Target p95** |
| --- | --- | --- | --- | --- |
| **POST /api/v1/auth/login** | Spring Boot | All 5 Roles | Validates BCrypt hash, issues signed JWT (15m access + 7d refresh). | < 120 ms |
| **POST /api/v1/visitors/pass** | Spring Boot | RESIDENT, ADMIN | Creates time-boxed visitor pass with unique 6-digit OTP & QR payload. | < 150 ms |
| **PATCH /api/v1/visitors/{id}/checkin** | Spring Boot | SECURITY_GUARD | Validates active window, records entry timestamp, prevents replay use. | < 120 ms |
| **POST /api/v1/complaints** | Spring + AI | RESIDENT | Saves ticket in MySQL, calls FastAPI /predict/ticket with 1.5s fallback. | < 450 ms |
| **PATCH /api/v1/complaints/{id}/override** | Spring Boot | ADMIN, STAFF | Logs human category/urgency correction into ai_audit_logs for retraining. | < 150 ms |
| **POST /api/v1/amenities/book** | Spring Boot | RESIDENT | Enforces DB unique constraint on (amenity_id, slot_date, slot_window). | < 180 ms |
| **POST /api/v1/assistant/query** | Spring + AI | RESIDENT, ADMIN | Strips PII, retrieves cited bylaw chunks via FAISS, enforces confidence gate. | < 1,400 ms |

| **SECTION 05  \|  COMPONENT TRADE-OFFS, RISK MITIGATIONS & TEAM OWNERSHIP**<br>Granular Technology Choices and Actionable Readiness Checklist for Week 5 Vertical Slice |
| --- |

| **Subsystem** | **Chosen Option** | **Rejected Alternative** | **Engineering Rationale** |
| --- | --- | --- | --- |
| **Authentication** | Stateless JWT + Role Claims | Server-Side HTTP Sessions | Eliminates sticky-session state across React SPA and mobile gate views while embedding flat_id & role directly in claims. |
| **Vector Store (RAG)** | Local FAISS Index on Disk | Managed Cloud Pinecone DB | Zero external cost, sub-20ms retrieval for <500 community policy chunks, and zero resident data leaving local server. |
| **Complaint Classifier** | TF-IDF + Calibrated Logistic Regression | Fine-Tuned 7B LLM | Trains in <2 seconds on CPU, achieves >0.82 Macro F1 on structured tickets, and yields calibrated probabilities for routing. |
| **Double-Booking Lock** | MySQL Composite Unique Index | In-Memory Java Synchronized Lock | Database-level constraint guarantees zero race conditions even across multiple Spring Boot worker instances. |

**Team Execution Plan —** Week 4 Completion & Week 5 Vertical Slice Ownership (Team 3):

**Gautham (Technical Lead / Architect):** Finalized Approach B blueprint, OpenAPI contract definitions, Spring Security JWT filter chain, and Docker Compose orchestration.

**Nitesh Gujjari (ML Lead):** Packages Week 3 TF-IDF + Logistic Regression baseline and FAISS policy retriever into FastAPI endpoints (/predict/ticket, /rag/ask).

**M Rikesh (Software / Data Engineer):** Implements MySQL 8.0 DDL migrations (users, flats, complaints, ai_audit_logs) and Spring Data JPA repositories + REST controllers.

**K Nikitha (QA / Deployment / Product):** Builds Postman/Pytest API contract verification suite, tests circuit-breaker fallback behavior, and validates Week 5 vertical slice UI.
