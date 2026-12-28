# CommunityHub End-to-End Test Report

- **Branch:** `test/end-to-end` (base: `main` at `62a4143`, including PR #6 `feature/notifications-announcements`)
- **Date:** 2026-12-28
- **Backend runtime:** Java 21.0.11, Spring Boot 3.4.4, port `8082`, real MySQL `8.0.46`, Flyway schema version `7` (`V1`–`V7`)
- **Frontend runtime:** Node/Vite `6.4.6`, React `19.3.1`, TypeScript `5.7`, port `5173`
- **Browser automation:** Playwright (`%TEMP%\pw-venv`) driving system Chrome headless

---

## 1. Automated Test Results

### 1.1 Backend — H2 MySQL Mode (Full Suite)
- **Command:** `mvn -f backend/pom.xml -B test`
- **Result:** `48` run, `0` failures, `0` errors, `0` skipped (`BUILD SUCCESS`, `53.961 s`)

### 1.2 Backend — Real Local MySQL 8.0.46 (All 7 Integration Test Classes)
- **Command:** `mvn -f backend/pom.xml -B test "-Dtest=HealthControllerTest,ComplaintSliceIntegrationTest,VisitorSliceIntegrationTest,VisitorWebSocketIntegrationTest,NotificationSliceIntegrationTest,NotificationWebSocketIntegrationTest,AnnouncementSliceIntegrationTest"` (with datasource env vars pointing at local MySQL `8.0.46` from `.env`, values hidden)
- **Result:** `35` run, `0` failures, `0` errors, `0` skipped (`BUILD SUCCESS`, `50.165 s`)
- **Local data isolation check:**
  - `ComplaintSliceIntegrationTest.java` updated to use per-test UUID suffixes for community names and test emails so tests do not collide with existing local data.
  - `VisitorSliceIntegrationTest.tearDown()` updated to delete `visitors` unconditionally by `community_id IN (?, ?)` so teardown cleans up its own records even if a test throws early.
  - Baseline row counts **before** and **after** MySQL 8 test run were identical:
    - `communities=1`, `users=4`, `flats=2`, `user_flats=2`, `complaints=2`, `visitors=0`, `notifications=0`, `announcements=0`, `idempotency_keys=5`

### 1.3 CI Configuration Update
- Updated `.github/workflows/ci.yml` so the real MySQL 8 CI job runs all 7 integration test classes (`HealthControllerTest`, `ComplaintSliceIntegrationTest`, `VisitorSliceIntegrationTest`, `VisitorWebSocketIntegrationTest`, `NotificationSliceIntegrationTest`, `NotificationWebSocketIntegrationTest`, `AnnouncementSliceIntegrationTest`) instead of only `ComplaintSliceIntegrationTest,HealthControllerTest`.
- Note: GitHub Actions CI has not executed on this branch yet because changes are uncommitted.

### 1.4 Frontend — Typecheck, Unit Tests & Production Build
- `npm --prefix frontend run typecheck` (`tsc --noEmit`): passed (`0` errors)
- `npm --prefix frontend test` (`vitest run`): `2` files passed, `14` tests passed (`src/ws.test.ts`: 2, `src/App.test.tsx`: 12)
- `npm --prefix frontend run build` (`vite build`): passed (`dist/assets/index-Cs0GpWLr.js` `309.95 kB`, `gzip: 88.51 kB`)

---

## 2. Full Demo End-to-End Verification (Real MySQL 8 + Playwright)

Executed `full_demo_e2e.py` against `http://localhost:8082` (backend, `COMPLAINT_REMINDER_POLL_MS=2000`, default 24h overdue threshold with 1-hour minimum unchanged) and `http://localhost:5173` (frontend) with three simultaneous browser contexts (Admin `1280x800`, Resident A `1280x800`, Guard `360x740`).

| Step | Flow Verified | Result |
| --- | --- | --- |
| 1 | Resident A logs in and submits a `HIGH` `PLUMBING` complaint via UI | PASS |
| 2 | Admin receives live `COMPLAINT_CREATED` bell notification (`1 unread`), marks it read, updates status `OPEN -> IN_PROGRESS` with resolution notes, and toggles summary periods (`This week`, `This month`, `Today`) | PASS |
| 3 | Resident A receives live `COMPLAINT_STATUS_CHANGED` bell notification (`1 unread`) without reloading | PASS |
| 4 | Guard registers a `Delivery` visitor for Flat `A-101` on `360px` mobile; Resident A sees live pending visitor banner without reloading and clicks `Approve`; Guard sees status update live to `Approved` without reloading | PASS |
| 5 | Admin posts an `EMERGENCY` announcement; Resident A and Guard view it read-only (zero post form) | PASS |
| 6 | Synthetic complaint backdated by 25h triggers exactly `1` `COMPLAINT_OVERDUE_REMINDER` for Admin without incrementing `complaints.version` | PASS |
| 7 | Console errors, uncaught page errors, and `360px` mobile horizontal overflow | PASS (`0` console errors, `0` page errors, `0` horizontal overflow) |
| 8 | Cleanup restored exact baseline row counts (`1/4/2/2/2/0/0/0/5`) | PASS |

### Wrong-Role & Other-Flat / Other-User Access Matrix (Real MySQL 8)

| Caller | Action | Expected | Observed |
| --- | --- | --- | --- |
| `RESIDENT` (A-101) | `POST /api/v1/announcements` | `403` | `403` |
| `RESIDENT` (A-101) | `GET /api/v1/complaints/summary?period=TODAY` | `403` | `403` |
| `RESIDENT` (A-101) | `PATCH /api/v1/complaints/{compA}` | `403` | `403` |
| `RESIDENT` (A-101) | `GET /api/v1/flats` | `403` | `403` |
| `RESIDENT` (A-101) | `POST /api/v1/visitors` | `403` | `403` |
| `GUARD` | `POST /api/v1/announcements` | `403` | `403` |
| `GUARD` | `GET /api/v1/complaints` | `403` | `403` |
| `GUARD` | `GET /api/v1/complaints/summary?period=TODAY` | `403` | `403` |
| `GUARD` | `PATCH /api/v1/visitors/{visA}/decision` | `403` | `403` |
| `ADMIN` | `POST /api/v1/complaints` | `403` | `403` |
| `ADMIN` | `POST /api/v1/visitors` | `403` | `403` |
| `ADMIN` | `GET /api/v1/flats` | `403` | `403` |
| `ADMIN` | `PATCH /api/v1/visitors/{visA}/decision` | `403` | `403` |
| `RESIDENT` (B-202) | `GET /api/v1/complaints/{compA}` | `404` | `404` |
| `RESIDENT` (B-202) | `GET /api/v1/visitors/{visA}` | `404` | `404` |
| `RESIDENT` (B-202) | `PATCH /api/v1/visitors/{visA}/decision` | `404` | `404` |
| `RESIDENT` (B-202) | `PATCH /api/v1/notifications/{notifA}/read` | `404` | `404` |
| `RESIDENT` (B-202) | `GET /api/v1/notifications` excludes A-101's notification | excluded | excluded |

---

## 3. Supply-Chain Risk Audit

### 3.1 Java / Maven Backend Dependencies (`backend/`)
- **Status:** **not audited**
- `supply-chain-risk-auditor` supports npm, PyPI, and Go only; Maven/Java (`backend/pom.xml`) is unsupported and was not audited.

### 3.2 Frontend npm Dependencies (`frontend/`)
- **Collector run:** `uv run .agents/skills/supply-chain-risk-auditor/scripts/collect.py frontend` + `render.py` (`2026-12-28T04:00:38+00:00`)
- **Manifests read:** `package.json`, `package-lock.json` (`14` direct dependencies, `231` registry-verified transitive packages, `6` transitive entries unverified against a public registry)
- **Production dependencies (`3`):** `@stomp/stompjs 7.5.0`, `react 19.3.1`, `react-dom 19.3.1` — **0 known advisories** (`npm --prefix frontend audit --omit=dev`: `found 0 vulnerabilities`).
- **Build-time / dev-only advisories** (confirmed via `npm --prefix frontend audit`; none ship in `dist/`):

| Package | Version | Scope | Advisory IDs | npm audit Severity | Fix Path |
| --- | --- | --- | --- | --- | --- |
| `tinypool` | `1.1.1` | build-time only (transitive via `vitest`) | `GHSA-5gmw-xhrv-c9v3`, `GHSA-85c8-ppgw-ccpr` | critical | `vitest@5.1.2` (breaking major upgrade) |
| `parse5` | `7.3.0` | build-time only (transitive via `jsdom`) | `GHSA-wp8c-jm64-5g84` | high | `jsdom@31.3.0` (breaking major upgrade) |
| `vitest` / `@vitest/mocker` | `3.2.7` | build-time only | `GHSA-82fw-gwwq-j7x9`, `GHSA-qxg6-89mg-rqv8` | moderate | `vitest@5.1.2` (breaking major upgrade) |

- **Follow-up (deferred):** No dependency versions were changed on this branch because production dependencies carry zero known advisories and remediating the dev-only findings requires breaking major upgrades (`vitest@5.1.2`, `jsdom@31.3.0`). Open a dedicated follow-up PR to evaluate and upgrade `vitest` 5.x and `jsdom` 31.x compatibility.
- **Publisher concentration (build-time only):** `@types/react 19.3.4` and `@types/react-dom 19.3.0` report a single listed human publisher (`types`).
- **Install-time scripts:** `0/14` direct dependencies execute install-time scripts.
- **Unassessable criteria & limits:**
  - `gh` is not installed or authenticated, so GitHub API rate-limited repository-level signals (`Repository archived`, `Maintenance activity`, `Security policy published`, and all 4 OpenSSF Scorecard criteria: `0/14` assessed).
  - `6` lockfile entries (`@emnapi/core 1.11.3`, `@emnapi/runtime 1.11.3`, `@emnapi/wasi-threads 1.2.3`, `@napi-rs/wasm-runtime 1.2.2`, `@tybys/wasm-util 0.10.3`, `tslib 2.8.1`) resolved from an undeclared source in `package-lock.json` and were not checked against npm registry-keyed advisories.
  - `14` HTTP errors occurred across upstream repository checks during collection (13 rate-limited by GitHub, 1 no response for `react-dom`).
  - `os.getuid` cache ownership check is POSIX-only (not verified on Windows).

---

## 4. Known Limitations
- `STAFF` and `COMMITTEE` UI flows were not browser-tested because those roles currently render `Access limited` in the SPA; their backend `403` restrictions are covered by Maven integration tests.
- Local backend tests passed on real MySQL `8.0.46`; GitHub Actions CI run status will be available after the branch is pushed and a PR is opened.
