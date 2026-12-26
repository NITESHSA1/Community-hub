# CommunityHub Cross-Document Audit (Week 1)

**Branch:** `week1/audit`  
**Scope:** `README.md`, `AGENTS.md`, and `docs/plan/week1.md`–`week9.md` (converted from `week1.docx`–`week9.docx`).  
**Repository state checked:** `origin` = `https://github.com/NITESHSA1/Community-hub`, `main` at `2f3d0d8`.  
**Tracked files currently on `main`:** `README.md` only.

> [!IMPORTANT]
> No existing document (`README.md` or `docs/plan/*`) has been edited, and no application code has been written. All findings below are grounded strictly in the files inspected. Embedded PNG diagrams inside `week3.docx`–`week9.docx` (12 images total) were not OCR-scanned.

---

## 1. Contradictions Between Documents

### 1.1 Stack, Layout & Technical Design

| ID | Area | Conflicting Statements | Sources |
| --- | --- | --- | --- |
| C-01 | **Java version** | **Java 21** vs **Java 17**. | `AGENTS.md` (Java 21) vs `docs/plan/week8.md` (Java 17) |
| C-02 | **ML folder name** | **`ml/`** vs **`ml-service/`**. | `AGENTS.md` (`ml/`) vs `week5.md`, `week6.md`, `week8.md` (`ml-service/`) |
| C-03 | **Frontend language** | **TypeScript** vs plain **JSX** / unspecified `React.js`. | `AGENTS.md` (TypeScript) vs `week5.md` (`ComplaintSlicePage.jsx`) and `README.md` / `week1.md` / `week4.md` (`React.js`) |
| C-04 | **DB schema management** | **Flyway migrations only** vs manual **`database/init.sql`**. | `AGENTS.md` & `week8.md` (Flyway) vs `week5.md` (`database/init.sql` via `mysql <`) |
| C-05 | **Architecture style & AI topology** | Modular monolith + Python FastAPI sidecar (`AGENTS.md`, `week4.md`) vs client-server calling an **LLM API** directly with no FastAPI sidecar (`README.md`) vs **"four-container microservice stack"** (`week8.md`). | `AGENTS.md`, `README.md`, `week4.md`, `week8.md` |
| C-06 | **Vector store (RAG)** | **Local FAISS index on disk** vs **ChromaDB**. | `week4.md` (FAISS explicitly selected) vs `week8.md` & `week9.md` (ChromaDB, with no ADR) |
| C-07 | **ML classifier choice** | `TF-IDF + Logistic Regression` selected & fine-tuned LLMs rejected (`week4.md`); 8-row in-memory `LogisticRegression` (`week5.md`); `EXP-03` TF-IDF(1,2) LogReg promoted (`week6.md`); **Fine-Tuned DistilBERT + LLM Hybrid Router (`EXP-06`)** selected (`week7.md`–`week9.md`). | `AGENTS.md` (scikit-learn), `week4.md`, `week5.md`, `week6.md`, `week7.md`, `week8.md`, `week9.md` |
| C-08 | **Undocumented Redis dependency** | Redis token-counter middleware assumed in `week9.md`, but Redis is absent from the stack and the 4-container `docker-compose.yml`. | `week9.md` vs `AGENTS.md`, `README.md`, `week4.md`, `week8.md` |
| C-09 | **ML timeout / circuit breaker** | **1.5 s (1500 ms)** vs **300 ms / >350 ms**. | `week4.md`, `week5.md`, `week6.md` (1.5 s) vs `week9.md` (`>350 ms` summary, `300ms timeout` in FM-01) |
| C-10 | **AI routing & RAG thresholds** | Complaint auto-route: `>= 0.70` (`week4.md`) vs `>= 0.30` (`week5.md`) vs `< 0.78` to LLM and `< 0.60` manual (`week7.md`, `week8.md`, `week9.md`). RAG abstention: `< 0.65` (`week4.md`, `week6.md`) vs `< 0.72` (`week9.md`). | `week4.md`, `week5.md`, `week6.md`, `week7.md`, `week8.md`, `week9.md` |
| C-11 | **JWT expiration & refresh flow** | **15m access + 7d refresh token** vs **24-hour stateless HS256 JWT** (no refresh token). | `week4.md` vs `week8.md` |
| C-12 | **API endpoint paths** | Complaints: `POST /api/complaints` (`week3.md`) vs `POST /api/v1/complaints` (`week4.md`, `week5.md`) vs `/api/tickets POST` (`week9.md`). ML triage: `POST /predict/ticket` (`week4.md`–`week6.md`) vs `POST /api/v1/ml/triage` (`week7.md`). | `week3.md`, `week4.md`, `week5.md`, `week6.md`, `week7.md`, `week9.md` |
| C-13 | **Dataset size & Experiment ID collisions** | `week3.md`: `N = 1,000` (70/15/15) + 120 FAQs. `week6.md`: `EXP-01`–`EXP-05` log LogReg (`0.6120`, `0.7840`, `0.8360`, `0.8350`) and RAG (`0.8810*` on 40 FAQs). `week7.md`: `N = 1,200` (840/180/180) and **reuses `EXP-01`–`EXP-05` for different models and different scores** (`0.64`, `0.79`, XGBoost `0.82`, DistilBERT `0.88`, LLM Zero-Shot `0.86`, Hybrid `0.90`). | `week3.md`, `week6.md`, `week7.md` |
| C-14 | **Complaint category taxonomy** | `{Plumbing, Electrical, Security, Cleanliness, Amenities, Billing_Admin}` vs `{PLUMBING, ELECTRICAL, LIFT_ELEVATOR, HOUSEKEEPING, PARKING_SECURITY, AMENITIES}`. Both are described as "6 classes". | `week3.md` vs `week5.md` (and `week6.md` mentioning Lift issues) |
| C-15 | **Urgency label set** | `{Low (72h), Medium (24h), High_Emergency (4h)}` vs `{LOW, MEDIUM, HIGH}` vs references to **`Critical`** urgency. | `week3.md` vs `week5.md` vs `week7.md`, `week8.md`, `week9.md` |
| C-16 | **Input size limit** | **`10 KB text limits`** vs **`@Size(max=2000)`** on DTOs. | `week9.md` (summary & FM-04) vs `week9.md` (Section 3 DTO table) |
| C-17 | **GitHub repository URL** | Actual cloned repo is `https://github.com/NITESHSA1/Community-hub`, vs `"To be added"` in `week1.md` §5, vs `https://github.com/team3-communityhub/community-hub.git` in `week8.md`. | `week1.md` §5 vs §13 vs `week8.md` vs Git `origin` |
| C-18 | **Sync vs async ML call** | `week4.md` describes `POST /api/v1/complaints` calling FastAPI inline (synchronous REST call with 1.5s timeout), while Figure 2 caption says "asynchronous ML triage". | `week4.md` |

### 1.2 Roles & Team Responsibilities

| ID | Area | Conflicting Statements | Sources |
| --- | --- | --- | --- |
| C-19 | **Role enum naming** | `ADMIN`, `RESIDENT`, `GUARD`, `STAFF`, `COMMITTEE` vs `SECURITY_GUARD`. Also `week2.md` §3.2 merges "Administrators and Committee Members" into one subsection while `FR-02` and other docs separate them. | `AGENTS.md` vs `week4.md` (`SECURITY_GUARD`), `week2.md` |
| C-20 | **Team member ownership shifts** | `README.md`, `week1.md`, `week4.md`: **M Rikesh = Software / Data Engineer (MySQL + backend APIs)**, **K Nikitha = QA / Deployment / Product**. `week5.md`: **K Nikitha + Gautham = Frontend**. `week7.md`–`week9.md`: **M Rikesh = Frontend / UI**, **Gautham = Backend / DevOps / Resilience**, **K Nikitha = QA & Docs / Chaos QA**. | `README.md`, `week1.md`, `week4.md`, `week5.md`, `week7.md`, `week8.md`, `week9.md` |

### 1.3 Features & Requirement IDs

| ID | Area | Conflicting Statements | Sources |
| --- | --- | --- | --- |
| C-21 | **`FR-xx` ID drift** | In `week2.md` §5: `FR-03` = Resident Mgmt, `FR-04` = Visitor Mgmt, `FR-05` = Complaint Mgmt, `FR-06` = Announcements, `FR-07` = Maintenance Records, `FR-09` = Staff Mgmt, `FR-12` = Dashboard & Reports. Later docs remap them: `week4.md` uses `FR-03` = Visitor Gate Pass, `FR-04`/`07`/`09` = Amenity/billing ACID locks, `FR-05`/`06` = AI Complaint Routing & SLA, `FR-12` = Zero Cross-Flat Leakage / RAG Q&A; `week7.md`–`week8.md` use `FR-06` = SLA Urgency Triage and `FR-11`/`FR-12` = Grounded Assistant. | `week2.md` vs `week4.md`, `week5.md`, `week7.md`, `week8.md` |
| C-22 | **QR visitor passes: future vs core** | Explicitly **Future Scope / Extension** in `README.md`, `week1.md`, and `week2.md`, yet treated as **core in-scope functionality** in `week4.md` and `week8.md`. | `README.md`, `week1.md`, `week2.md` vs `week4.md`, `week8.md` |
| C-23 | **12 advertised modules vs FR list & Week 4–9 docs** | `README.md` & `week1.md` list 12 modules (incl. Parking, Finance, Document Management). `week2.md` FR-01–FR-12 omits Parking, Finance, and Document Management as standalone FRs. `week4.md`–`week9.md` focus almost solely on Complaints/AI, RAG FAQ, Visitor Pass, and Amenities. | `README.md`, `week1.md` vs `week2.md` vs `week4.md`–`week9.md` |
| C-24 | **AI feature scope drift** | `README.md`, `week1.md`, `week2.md` include complaint classification, FAQ, **summarization**, **announcement drafting**, and **recurring issue detection**. `week3.md`–`week9.md` keep only classification (`ML-01`), urgency (`ML-02`), and RAG FAQ (`ML-03`). | `README.md`, `week1.md`, `week2.md` vs `week3.md`–`week9.md` |
| C-25 | **Multilingual scope** | English & Telugu multilingual support is **Future Scope** in `README.md` and `week1.md`, yet Hinglish / Telugu-English code-mixed tickets are an active 19% evaluation slice in `week3.md` and `week7.md`. | `README.md`, `week1.md` vs `week3.md`, `week7.md` |

### 1.4 Timeline & Project State

| ID | Area | Conflicting Statements | Sources |
| --- | --- | --- | --- |
| C-26 | **Planned vs completed timeline** | `README.md` outlines a 12-week roadmap. `docs/plan/` contains Weeks 1–9 written in past tense as completed/verified/deployed milestones (Weeks 10–12 absent), while Git history is still at Week 1 (`README.md` only). | `README.md`, Git history vs `week3.md`–`week9.md` |
| C-27 | **Unplanned jump from Week 5 to Week 8** | `week5.md` describes a single unauthenticated complaints vertical slice. `week8.md` claims all 5 roles, `FR-01` to `FR-12`, Flyway seeds (24 flats, 50 tickets, 15 SOPs), QR passes, and Swagger exist — with no implementation plan covering Weeks 6–7 for those modules. | `week5.md` vs `week8.md` |

---

## 2. Claims of Built, Tested, or Deployed Work Not Supported by the Repo

> [!WARNING]
> **Actual repository contents on `main`:** `README.md` only (2 commits). There are **no** `frontend/`, `backend/`, `ml/`, `ml-service/`, `database/`, `docker-compose.yml`, `.env.example`, `docs/RUNBOOK.md`, tests, datasets, model weights, experiment CSV/JSON logs, CI workflows, or live staging URLs in the repository.

| ID | Document | Unsupported Claim | Evidence Gap in Repo |
| --- | --- | --- | --- |
| U-01 | `week3.md` | Constructed synthetic dataset (`N = 1,000` complaints + 120 FAQs), audited MySQL tables, ran MinHash deduplication, and executed Tier 0/1/2 baselines with logged confusion matrices. | No dataset, SQL schema, pipeline script, or confusion matrix exists. |
| U-02 | `week4.md` | *"Finalized Approach B blueprint, OpenAPI contract definitions, Spring Security JWT filter chain, and Docker Compose orchestration."* | No OpenAPI spec, Java code, or `docker-compose.yml` exists. |
| U-03 | `week5.md` | *"Team 3 implemented a complete vertical slice... Every layer of Approach B is wired together and runnable locally"* (`VS-01`–`VS-04`). | Only pasted code snippets inside a `.docx`. Even the snippets omit `pom.xml`, `package.json`, `Complaint.java`, `ComplaintRepository.java`, `ComplaintService.java`, `train_baseline.py`, and `docker-compose.yml`. |
| U-04 | `week6.md` | **`45 / 45` automated tests passed**, **`84.6%` combined coverage**, `TS-01`–`TS-05` 100% pass rates, dataset SHA-256 `8f94c21a04e1`, and logged runs `EXP-01`–`EXP-05` (`logs/experiment_log.csv`). | No tests, coverage report, data file, or CSV log exist. The pasted `ComplaintIntegrationTest.java` also uses `List.of(...)` without importing `java.util.List` and would not compile as written. |
| U-05 | `week7.md` | Frozen `N = 1,200` dataset, 6 executed experiments (`EXP-01`–`EXP-06`) with exact metrics (`Macro F1 = 0.90`, `Critical Recall = 0.95`, `FAQ Faithfulness = 0.95`, `145 ms P95`, `$0.34 / 1K`), slice diagnostics, `distilbert-communityhub-v1.pt`, and *"PII Guardrail Verified"*. | No dataset, training code, model weights, benchmark harness, evaluation JSON, or PII scrubber tests exist. |
| U-06 | `week8.md` | Deployed 4-container stack + **cloud staging deployment**, Flyway `V1__init.sql` (5 demo accounts, 24 flats, 50 tickets, 15 SOPs), Swagger UI, **`DEP-01`–`DEP-05` VERIFIED**, `README.md` committed to root, and fresh-machine QA verification by K Nikitha. | No Dockerfiles, `docker-compose.yml`, Flyway migrations, `.env.example`, staging URL, updated `README.md`, or verification logs exist. |
| U-07 | `week9.md` | **`8/8` FMEA chaos tests (`FM-01`–`FM-08`) PASS**, all security/guardrail checks `[✓] Verified`, active Actuator/Logback/Structlog/Redis telemetry, and **`docs/RUNBOOK.md` added to repository**. | No code, chaos test scripts/logs, monitoring configs, or `docs/RUNBOOK.md` exist. |

---

## 3. Missing Requirements and Security / Privacy Gaps

### 3.1 Security & Privacy Gaps

| ID | Category | Gap Description | Affected Docs |
| --- | --- | --- | --- |
| S-01 | **Missing auth, RBAC & ownership in code snippet** | `week5.md` `ComplaintController.java` has **no Spring Security, no JWT check, no role or flat-ownership check, and `@CrossOrigin(origins = "*")`**. `GET /api/v1/complaints` exposes all residents' names/flats/complaints, and `POST` trusts client-supplied `residentName` and `flatNumber` instead of deriving identity from JWT. | `week5.md` |
| S-02 | **Incomplete auth & session design** | Missing password strength policy, account lockout/recovery, refresh-token revocation/logout flow, multi-flat resident claims, and tenant move-out access revocation. | `week4.md`, `week8.md`, `week9.md` |
| S-03 | **Missing endpoint × role × ownership matrix** | No single table defining allowed operations and row-level ownership rules for all 5 roles across every module (especially bills, visitor logs, complaints, documents, and audit logs). | `week2.md`, `week4.md`, `week8.md` |
| S-04 | **Hardcoded credentials & placeholder secrets in docs** | `week8.md` lists `ch_admin / <REDACTED>`, `<REDACTED>`, `<REDACTED>`, `<REDACTED>`, `<REDACTED>`, `<REDACTED>`, and `<REDACTED>`. Without strict `dev`-only profile separation, weak demo credentials risk leaking into staging/production. | `week8.md` |
| S-05 | **No `.gitignore` or `.env.example`** | Neither file exists in the repo, risking accidental commits of `.env`, JWT keys, DB credentials, LLM keys, or local DB dumps once coding begins. | Repo root |
| S-06 | **Input validation & error contract violations** | `week5.md` uses raw `Map<String, String>` (no DTOs, no `@Valid`) and returns JPA entity `Complaint` directly. No single standardized error JSON schema is defined across the docs (required by `AGENTS.md`). | `week5.md`, `AGENTS.md` |
| S-07 | **Underspecified PII redaction & external LLM consent** | `week7.md` / `week9.md` rely on a "regex PII scrubber" before sending text to an external LLM API, but do not define patterns (names, flats, phones, emails, IDs, license plates), test cases, or resident consent rules. Regex alone cannot reliably detect free-text person names. | `week7.md`, `week9.md` |
| S-08 | **Data retention & deletion policy missing** | No rules for purging/anonymizing departed resident data, visitor gate logs, expired OTPs, or audit logs. | `week2.md`–`week9.md` |
| S-09 | **Unauthenticated internal ML sidecar** | `week5.md` binds FastAPI to `0.0.0.0:8000` with no internal service-to-service auth token or network policy. | `week5.md`, `week8.md` |
| S-10 | **Multi-community (`community_id`) isolation gap** | `week3.md` specifies `visibility = 'PUBLIC_RESIDENT'` and `week9.md` mentions a tenant metadata filter, but no canonical `community_id` scoping rule exists across DB tables, APIs, and vector search. | `week3.md`, `week4.md`, `week9.md` |
| S-11 | **Personal details / images review** | No real phone numbers or real personal emails were found in text or XML metadata (`author='python-docx'`). Team member names (`Gautham`, `Nitesh Gujjari`, `M Rikesh`, `K Nikitha`) appear in public `README.md` and `week1`–`week9`. Synthetic names (`Ananya Rao`, `Rohan Verma`, `Karthik`, `Vikram Nair`) appear in `week5.md`–`week6.md`. **12 embedded images in `week3.docx`–`week9.docx` were not OCR-checked.** | `README.md`, `week1.md`–`week9.md` |

### 3.2 Missing Functional, Data & Operational Requirements

| ID | Category | Gap Description |
| --- | --- | --- |
| M-01 | **Incomplete canonical DB schema** | No full column-level DDL specification exists for `communities`, `towers`, `flats`, `users`, `user_flats`, `visitors`, `visitor_passes`, `maintenance_bills`, `payments`, `amenities`, `bookings`, `announcements`, `staff`, `parking_slots`, `vehicles`, `documents`, `notifications`, `ai_audit_logs`, and `idempotency_keys`. |
| M-02 | **Missing API specs for core modules** | Only 7 endpoints are sketched (`week4.md`). Full CRUD, pagination, sorting, filtering, and state-transition contracts are missing for residents, flats, billing, payments, announcements, staff, parking, finance, documents, and notifications. |
| M-03 | **Missing MVP vs. Future Scope cutline** | No explicit prioritization separates must-ship 12-week MVP features from stretch/future items across the 12 advertised modules. |
| M-04 | **Missing file-upload security rules** | `week3.md` introduces `attachment_flag` on complaints, and `README.md`/`week1.md` include Document Management, yet there are no rules for allowed MIME types, max size, safe storage, filename sanitization, or access checks. |
| M-05 | **Missing operational & timezone requirements** | No specs for backups/restore (RPO/RTO), log rotation, UTC vs. IST timezone handling, idempotency on payments & visitor check-in, or accessibility/mobile responsiveness criteria. |
| M-06 | **Missing AI governance & evaluation protocol** | No formal bias/fairness check across English vs. Hinglish/Telugu-English tickets, no human-override retraining approval flow, no prompt-injection test suite beyond one row (`FM-05`), and no model rollback procedure. |
| M-07 | **Missing CI/CD & secret-scanning gates** | No specification for automated PR checks (build, lint, unit/integration tests, secret scanning, dependency vulnerability checks). |

---

## 4. Recommended Fixes & Trade-Offs

Each fix below awaits your approval **before** any existing document is edited.

| Group / IDs | Recommended Fix | Trade-Off |
| --- | --- | --- |
| **C-01 to C-04** (Java 21, `ml/`, TypeScript, Flyway) | Make `AGENTS.md` the single source of truth; update `week4`–`week9` docs (or add a single `docs/decisions.md` + alignment note) to **Java 21**, **`ml/`**, **React + Vite + TypeScript + Tailwind**, and **Flyway-only** migrations. | Small upfront doc update; prevents split tooling, broken Dockerfiles, and wasted PR review debates. |
| **C-05** (Monolith vs microservices wording) | Clarify topology everywhere as **"Modular monolith (`backend/`, package by feature) + Python FastAPI AI sidecar (`ml/`) + React SPA (`frontend/`) + MySQL 8"**. Remove "microservice" phrasing for core modules. | Less resume buzzword appeal, but dramatically simpler, faster to build, and matches `AGENTS.md` & `week4.md`. |
| **C-06 to C-08** (FAISS vs ChromaDB, DistilBERT vs LogReg, Redis) | **Lock MVP to scikit-learn (`TF-IDF + Logistic Regression`) + local FAISS (or simple SQL/BM25)** with **in-memory/Bucket4j rate limiting** — no Torch/DistilBERT/Redis/ChromaDB in Week 5–8 MVP. Keep DistilBERT, ChromaDB, and Redis as Week 7+ / v2 *proposals* gated by real measured runs on committed data. | Gives up potential +5–7% F1 until proven; cuts container RAM, startup time, external API cost, and complexity dramatically. |
| **C-09 to C-12** (Timeouts, thresholds, JWT, API paths) | Create one canonical **`docs/api-contract.md`** defining: API prefix `/api/v1/*`, ML route `/api/v1/ml/triage` (or `/predict/ticket`), timeout **1.5 s** (measured and tuned later), one confidence threshold table, **15m access + 7d refresh JWT** (or 1h access + dev refresh), and one standard error JSON shape. | Adds a small doc to maintain, but eliminates frontend/backend/ML integration bugs. |
| **C-13 to C-15** (Experiments, categories, urgencies) | Lock one **6-class category enum** (explicitly deciding between `Billing_Admin` vs `LIFT_ELEVATOR`, `Cleanliness` vs `HOUSEKEEPING`, `Security` vs `PARKING_SECURITY`) and one **3-level urgency enum** (`LOW`, `MEDIUM`, `HIGH` — or add `CRITICAL` as a 4th). Prefix experiment IDs by week (`W3-EXP-01`, `W6-EXP-01`, `W7-EXP-01`). | Requires re-mapping any draft scripts/notebooks once; prevents silent label mismatch and metric confusion. |
| **C-16** (`10 KB` vs `max=2000`) | Pick one explicit limit (e.g., `title <= 120 chars`, `description <= 2000 chars` with max HTTP payload `10 KB`). | Stricter cap rejects huge pastes, which is safer for UX and ML latency. |
| **C-17** (Repo URL) | Update `week1.md` §5 and `week8.md` to `https://github.com/NITESHSA1/Community-hub`. | None — fixes broken links. |
| **C-18** (Sync vs async ML call) | Choose synchronous REST call with timeout + fallback for MVP (simpler, immediate feedback); defer async queue until latency actually hurts. | User waits up to timeout on worst-case ML call, but avoids queue/polling complexity in MVP. |
| **C-19 to C-20** (Roles & team ownership) | Use exact role enums **`ADMIN`, `RESIDENT`, `GUARD`, `STAFF`, `COMMITTEE`** everywhere (separate `ADMIN` and `COMMITTEE`). Reconfirm and publish one current team-ownership table in `README.md` / `week1.md`. | Minor coordination check; prevents PR confusion and authorization bugs. |
| **C-21 to C-25** (`FR-xx` IDs & MVP scope) | Restore `week2.md` as the **canonical `FR-xx` registry** (add `FR-13+` for Parking, Finance, Document Mgmt, QR Passes — mark out-of-MVP items explicitly as `Phase 2 / Future`). Re-align `week3`–`week9` cross-references. Decide clearly whether QR passes and Hinglish/Telugu support are MVP or Future Scope. | Cuts scope visibly in writing (less "impressive" feature list), but makes the 12-week plan honest and achievable. |
| **C-26 to C-27 & U-01 to U-07** (Unsupported claims / status) | Add a clear banner at the top of `docs/plan/week3.md`–`week9.md` marking them **"Draft Blueprint / Target Spec — Not Yet Implemented or Verified in Repo"** (or rewrite past-tense claims to planned/target phrasing). Never copy unverified metrics (`0.90 F1`, `45/45 tests`, `8/8 chaos tests`, `VERIFIED`) into `README.md` or presentations until actually run and reproduced in Git. | Less polished narrative on paper, but **100% honest, defensible in review, and compliant with `AGENTS.md`**. |
| **S-01 to S-03** (Auth, RBAC, ownership) | Add a single **RBAC + Ownership Matrix** covering all 5 roles × every endpoint, enforcing JWT-derived identity (never trust `residentName`/`flatNumber` from request body) and strict CORS origins. | Slightly more boilerplate tests per endpoint; blocks IDOR / cross-flat data leaks. |
| **S-04 to S-05** (Credentials, `.env.example`, `.gitignore`) | Replace literal demo passwords in `week8.md` with env-var placeholders (`${DEMO_ADMIN_PASSWORD}`), keep any seeded weak passwords strictly in a local `dev` profile, and add `.gitignore` + `.env.example` before writing code. | One extra setup step (`cp .env.example .env`); prevents credential leaks in a public repo. |
| **S-06** (Validation & error format) | Define one error response DTO (e.g., `ErrorResponse`) and mandate request/response DTOs with Jakarta `@Valid` on every controller before coding starts. | Minor extra DTO classes; guarantees consistent frontend error handling and hides JPA internals. |
| **S-07 to S-08** (PII scrubbing & retention) | **Default MVP to local scikit-learn (no external LLM receives resident text).** If an external LLM is added later, enforce explicit opt-in consent, strict field allow-list (only sanitized text), and automated leakage tests. Document data-retention limits for departed residents, visitors, and logs. | Defers free-form LLM reasoning on complaints, but eliminates external PII leakage risk for the prototype. |
| **S-09 to S-10** (Internal ML auth & `community_id`) | Bind FastAPI only on internal Docker network + require shared `X-Internal-Token` header from `.env`. Decide single-community MVP vs `community_id` column on core tables (recommended: include `community_id` column in Flyway V1 even for 1 seeded community). | Tiny header/column overhead; prevents lateral access and painful schema rewrites later. |
| **S-11** (Public repo names & embedded images) | Confirm with the team that listing member names publicly in `README.md` / `docs/plan/` is OK, and visually inspect the 12 diagrams in `week3.docx`–`week9.docx` (or exclude `.docx` binaries from Git and track only `.md`). | Tracking `.md` only shrinks Git history and keeps diffs reviewable, at the cost of losing original formatting/embedded diagrams in Git. |
| **M-01 to M-07** (Schema, API, ops, uploads, AI, CI) | Before writing feature code, add concise baseline docs: (1) Flyway V1 schema blueprint, (2) `docs/api-contract.md` (with pagination + standard error DTO), (3) MVP vs Future cutline, (4) upload/timezone/backup defaults, and (5) GitHub Actions CI plan (build + test + secret scan). | Roughly 1–2 hours of planning; prevents rework and review surprises across Weeks 2–12. |

---

## 5. Decisions Requested Before Editing Any Document

Please confirm:
1. **Which fixes above you approve** (e.g., approve all, or specify any exceptions like FAISS vs ChromaDB, `LOW/MEDIUM/HIGH` vs `CRITICAL`, `Billing_Admin` vs `LIFT_ELEVATOR`, QR passes MVP vs Future, single vs multi-community `community_id`).
2. **Whether to keep the original `week1.docx`–`week9.docx` files in Git** alongside `week1.md`–`week9.md`, or commit **`.md` only**.
3. **Whether you approve committing & pushing `week1/audit`** with `AGENTS.md`, `docs/plan/`, and `docs/audit.md` as-is (note: `week8.md` originally contained demo/example passwords — now `<REDACTED>` — and `week1`–`week9` contain the team's names), **or** wait until approved doc fixes are applied first.
