# End-to-End Verification, MySQL 8 CI Hardening & Supply-Chain Audit Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Verify the entire CommunityHub demo flow end-to-end on real MySQL 8 (port `8082`) via Playwright (`webapp-testing`) including wrong-role and other-flat access, ensure all backend MySQL integration tests are independent of existing local data and run in CI, run `supply-chain-risk-auditor` on `frontend/` npm dependencies (fixing only serious issues via `systematic-debugging`), and document actual results in `docs/test-report.md` and `docs/demo-script.md`.

**Architecture:** Zero new product features. Make targeted test-isolation fixes in backend integration tests where hardcoded names/emails or conditional teardown could collide with existing local data, expand `.github/workflows/ci.yml`'s MySQL 8 step to run all 7 integration test classes (REST + WebSocket + Health), run the full Playwright E2E demo against real MySQL 8 on port `8082` using `%TEMP%\pw-venv` (reusing system Chrome), run `supply-chain-risk-auditor` on `frontend/`, and write factual `docs/test-report.md` and `docs/demo-script.md`.

**Tech Stack:** Java 21, Spring Boot 3.4.4, MySQL 8, Flyway (`V1`–`V7`), Maven, GitHub Actions CI, React 19 + Vite 6 + TypeScript 5.7, Playwright (`%TEMP%\pw-venv`), `uv` (`supply-chain-risk-auditor`).

**Spec:** User request (`test/end-to-end`), `AGENTS.md`, `docs/requirements.md`, `docs/architecture.md`.

## Global Constraints

- **No new features.** Fix only serious bugs/test-isolation defects or serious dependency vulnerabilities, using `systematic-debugging` (root cause first, failing test before fix, minimal fix).
- Branch: `test/end-to-end` created from pulled `origin/main` (`62a4143`, which includes PR #6 `feature/notifications-announcements`).
- Real MySQL 8 verification on port `8082` via `scripts/run-backend.ps1`; reuse `%TEMP%\pw-venv` and system Chrome.
- Remove only synthetic test data created by the verification run — never alter or wipe pre-existing local data.
- `supply-chain-risk-auditor` covers `frontend/` npm dependencies only (Maven/Java is unsupported); note `gh` CLI availability honestly if repo criteria are unassessable.
- Never invent results, timings, or metrics; record only observed outputs in `docs/test-report.md` and `docs/demo-script.md`.
- Do not commit until the user approves after reviewing results, docs, and `differential-review`.

## Review Focus

1. **MySQL 8 vs H2 differences:** All 7 integration tests (`HealthControllerTest`, `ComplaintSliceIntegrationTest`, `VisitorSliceIntegrationTest`, `VisitorWebSocketIntegrationTest`, `NotificationSliceIntegrationTest`, `NotificationWebSocketIntegrationTest`, `AnnouncementSliceIntegrationTest`) must pass on real MySQL 8 (`DATETIME(3)` precision, `REPEATABLE READ`, case-sensitivity, FK ordering) — not just H2 MySQL mode.
2. **Independence from pre-existing local DB data:** Running the integration suite against a local MySQL 8 database that already holds seeded demo accounts (`Default Community`, `admin@example.test`, etc.) or prior records must pass without duplicate-key collisions or leaked rows.
3. **Full demo flow coverage (UI + API):** Resident complaint -> admin notification & status update -> resident status notification -> guard visitor -> resident approval & live guard update -> admin overdue reminder check (via backdated synthetic row, 1-hour min intact) -> admin announcement (`EMERGENCY` pinned) -> resident & guard read-only announcements -> admin complaint summary (`TODAY`/`WEEK`/`MONTH`).
4. **Negative authorization coverage:** Wrong-role requests (`RESIDENT`/`GUARD`/`STAFF`/`COMMITTEE` hitting admin/guard/resident endpoints) and other-flat/other-user access (Resident B attempting to read/update Resident A's complaint, visitor, or notification, and STOMP subscription spoofing) must all return `403`/`404` or reject the STOMP frame.
5. **Serious issues only & honest reporting:** Unassessable dependency criteria (e.g., missing `gh` auth or Maven ecosystem) must be documented verbatim rather than hidden or treated as clean.

## File Structure

- Modify: `backend/src/test/java/com/communityhub/complaint/ComplaintSliceIntegrationTest.java` — isolate community names and test emails with per-test UUID suffix (only if needed / verified against real MySQL 8)
- Modify: `backend/src/test/java/com/communityhub/visitor/VisitorSliceIntegrationTest.java` — unconditionally delete `visitors` scoped by `community_id` in `@AfterEach` so FK teardown cannot fail
- Modify: `.github/workflows/ci.yml` — run all 7 MySQL 8 integration test classes in the existing real MySQL 8 CI job
- Create: `docs/test-report.md` — actual observed results across H2, real MySQL 8, CI config, Playwright E2E, wrong-role/other-flat checks, and supply-chain audit
- Create: `docs/demo-script.md` — step-by-step reproducible live demo script grounded in actual verified flows and screens
- Scratch (outside repo, `<appDataDir>/brain/<conversation-id>/scratch/`): Playwright E2E script, screenshots, and `supply-chain-risk-auditor` output JSON/report

---

### Task 1: Make MySQL 8 Integration Tests Data-Independent & Expand CI

**Files:**
- Modify: `backend/src/test/java/com/communityhub/complaint/ComplaintSliceIntegrationTest.java`
- Modify: `backend/src/test/java/com/communityhub/visitor/VisitorSliceIntegrationTest.java`
- Modify: `.github/workflows/ci.yml`

- [ ] **Step 1: Audit and update `ComplaintSliceIntegrationTest.java` to use a per-test UUID suffix for community names and emails (replacing `"Community One"`, `"Community Two"`, and fixed `*@test.local` addresses), and make `VisitorSliceIntegrationTest.tearDown()` delete `visitors` unconditionally by `community_id`.**
- [ ] **Step 2: Run all 7 backend integration test classes directly against real local MySQL 8 (using env vars from `.env` without printing values):**
  - `HealthControllerTest`
  - `ComplaintSliceIntegrationTest`
  - `VisitorSliceIntegrationTest`
  - `VisitorWebSocketIntegrationTest`
  - `NotificationSliceIntegrationTest`
  - `NotificationWebSocketIntegrationTest`
  - `AnnouncementSliceIntegrationTest`
- [ ] **Step 3: If any MySQL 8 failure occurs, apply `systematic-debugging` (reproduce, root-cause, failing check, minimal fix) and re-run.**
- [ ] **Step 4: Confirm existing local MySQL 8 row counts match baseline before/after running the test suite.**
- [ ] **Step 5: Update `.github/workflows/ci.yml` MySQL 8 test command to run all 7 integration test classes (keep existing `H2 test profile` step and packaged JAR startup health check).**

---

### Task 2: Supply-Chain Risk Audit (`frontend/`)

**Files:**
- Scratch output outside repo: `<appDataDir>/brain/<conversation-id>/scratch/supply-chain/`

- [ ] **Step 1: Run `supply-chain-risk-auditor` collector and renderer on `frontend/` using `uv run`:**
  - `uv run .agents/skills/supply-chain-risk-auditor/scripts/collect.py frontend --json <out>/findings.json`
  - `uv run .agents/skills/supply-chain-risk-auditor/scripts/render.py <out>/findings.json --out <out>/report.md`
- [ ] **Step 2: Read `report.md` and `findings.json` verbatim; document coverage table, unassessable criteria (e.g., missing `gh`), and note Maven/Java is unsupported by this collector.**
- [ ] **Step 3: Fix only serious, confirmed vulnerabilities (e.g., high/critical version-matched advisories with safe patch/minor upgrades) using `systematic-debugging` and re-run frontend tests/build if changed.**

---

### Task 3: Full Demo E2E Run on Real MySQL 8 (`localhost:8082`) via `webapp-testing`

- [ ] **Step 1: Start backend on port `8082` via `scripts/run-backend.ps1` and frontend via Vite (`5173`).**
- [ ] **Step 2: Execute a comprehensive Playwright (`%TEMP%\pw-venv`, system Chrome) + API E2E script covering:**
  - **Resident complaint:** Resident A submits a complaint with category, urgency, title, location, description.
  - **Admin notification & status update:** Admin sees unread bell badge & `COMPLAINT_CREATED` notification, marks read, updates status `OPEN -> IN_PROGRESS` with resolution notes.
  - **Resident status notification:** Resident A sees `COMPLAINT_STATUS_CHANGED` notification and updated complaint status.
  - **Guard visitor & resident approval:** Guard registers a visitor for Flat A -> Resident A sees live pending visitor banner + `VISITOR_REQUESTED` notification -> Resident A clicks Approve -> Guard sees status update live to `Approved`.
  - **Admin overdue reminder (live):** Backdate one synthetic complaint by 25h (keeping 1-hour minimum intact), confirm scheduler creates exactly 1 `COMPLAINT_OVERDUE_REMINDER` without bumping `complaints.version`.
  - **Admin announcement & summary:** Admin posts an `EMERGENCY` announcement and views `Summary` (`Today`, `This week`, `This month`); Resident A and Guard view the announcement read-only (no post form).
  - **Wrong-role & other-flat access checks:**
    - `RESIDENT`/`GUARD` cannot `POST /api/v1/announcements` (`403`), cannot view complaint summary (`403`), cannot `PATCH /api/v1/complaints/{id}` (`403`), cannot `GET /api/v1/flats` (`403`, resident).
    - `RESIDENT` cannot `POST /api/v1/visitors` (`403`); `GUARD` cannot `PATCH /api/v1/visitors/{id}/decision` (`403`) or `GET /api/v1/complaints` (`403`).
    - Resident B cannot view/update Resident A's complaint (`404`), cannot view/decide Resident A's visitor (`404`), cannot list/count/mark-read Resident A's notifications (`404`).
  - **Console/responsive check:** Zero console errors, zero page errors, zero horizontal overflow on 360px mobile.
  - **Screenshots:** Capture desktop (`1280x800`) and 360px mobile views across key steps.
  - **Cleanup:** Delete ONLY synthetic test records created by the E2E run and confirm DB matches baseline.
- [ ] **Step 3: Stop temporary background servers.**

---

### Task 4: Write `docs/test-report.md` & `docs/demo-script.md`, Verify & Review

**Files:**
- Create: `docs/test-report.md`
- Create: `docs/demo-script.md`

- [ ] **Step 1: Write `docs/test-report.md` strictly from actual observed test outputs (unit/H2, real MySQL 8 integration suite, Playwright E2E matrix, wrong-role/other-flat matrix, console/mobile check, supply-chain audit findings + unassessable rows, known limitations).**
- [ ] **Step 2: Write `docs/demo-script.md` with clear, repeatable live demo steps (prerequisites, accounts by role without printing passwords, timed walkthrough covering every verified flow, reset/cleanup notes).**
- [ ] **Step 3: Run `verification-before-completion` (re-check final tests/build if any code or config changed) and `differential-review` (report artifact covering `git diff` and confirming zero secrets or leaked local data).**
- [ ] **Step 4: Present summary, screenshots, doc links, and diff — do not commit until approved.**
