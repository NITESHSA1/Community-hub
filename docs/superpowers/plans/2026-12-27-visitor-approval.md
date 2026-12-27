# Visitor Approval Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement live, race-safe visitor registration and flat-resident approval over REST + STOMP WebSocket, with automatic unanswered-request expiry and a mobile-friendly Guard and Resident UI verified against real MySQL 8 on port `8082`.

**Architecture:** Add a new `visitor` feature module (`backend/src/main/java/com/communityhub/visitor`) backed by Flyway migration `V5__visitors.sql` and a minimal read-only flat-list endpoint in `flat`. Secure STOMP over native WebSocket at `/ws` with fail-closed JWT `CONNECT` auth, exact regex `SUBSCRIBE` ownership checks against live DB flat membership, blocked client `SEND`, and outbound active-membership/token-expiry re-verification. Use `@stomp/stompjs` on the frontend with REST re-sync on reconnect/focus so REST remains the source of truth.

**Tech Stack:** Java 21, Spring Boot 3.4.4 (`spring-boot-starter-websocket`, Data JPA, Security, Validation), MySQL 8 + Flyway, React 19, Vite 6, TypeScript 5.7, Tailwind CSS 4, `@stomp/stompjs`, Vitest, Playwright (`webapp-testing`).

**Spec:** User request (`feature/visitor-approval`), `AGENTS.md`, `docs/architecture.md` (§3, §4, §5.2), `docs/requirements.md` (`FR-02`).

## Global Constraints

- Follow `AGENTS.md`: controllers stay thin; logic in services; return DTOs, never entities; check role AND ownership on every endpoint; validate all input; one `ErrorResponse` format; schema changes only via new Flyway migration; no secrets or real resident data in Git; `.env.example` kept current.
- Real MySQL 8 verification is mandatory (H2 MySQL mode is fast CI/unit only). Backend runs on port `8082` via `scripts/run-backend.ps1`.
- Branching note: `AGENTS.md` specifies `week<N>/<task>`, and the user explicitly requested `feature/visitor-approval` (already created from pulled `origin/main` at `94ad8ac`). Confirm branch name before push/PR.
- Scope discipline: implement **only** visitor registration (`name`, `purpose`, `flat`), resident approve/reject, live WebSocket updates, unanswered expiry with "call the resident" prompt, and single-decision concurrency safety. **Do not** build check-in/check-out, vehicle numbers, pre-approval, QR/OTP passes, or in-app notification persistence (list as future ideas only).
- WebSocket security (`sharp-edges`):
  - Exact `/ws` handshake path only (no SockJS `/ws/**`).
  - Strict `CORS_ALLOWED_ORIGINS` allow-list (reject blank or `*` at startup).
  - JWT strictly in STOMP `CONNECT` header `Authorization: Bearer <token>` (never query params).
  - Client `SEND` unconditionally rejected.
  - Strict regex destination parsing on `SUBSCRIBE`: `^/topic/flats/([1-9][0-9]*)/visitors$` (`RESIDENT` with live DB active flat assignment) and `^/topic/gates/([1-9][0-9]*)/visitors$` (`GUARD` with exact `communityId`). Default-deny all other destinations and wildcards (`*`, `#`).
  - Re-verify active user, JWT expiration, and flat membership on outbound `MESSAGE` delivery.
  - Reject zero/negative/excessive timeout and poll configs at startup (`approvalTimeoutSeconds` in `[5, 86400]`, `expiryPollMs >= 500`).
  - Gate payloads carry no resident email, phone, bills, or user IDs.
- Authorization policy note for review: `GET /api/v1/visitors/{id}` and `PATCH /api/v1/visitors/{id}/decision` return **`404 NOT_FOUND`** for another flat's visitor (matching the existing `ComplaintService` IDOR-safe convention so residents cannot probe which visitor IDs exist in other flats). Confirm if `403` is preferred instead.

## Review Focus

1. **Concurrent decision race:** Two residents assigned to the same flat click Approve and Reject simultaneously (or resident decides at the exact millisecond the expiry scheduler runs). Exactly one wins via atomic conditional `UPDATE ... WHERE status = 'PENDING' AND expires_at > :now` (vs `<= :now`); the loser gets `409 Conflict` (`VISITOR_ALREADY_DECIDED` or `VISITOR_EXPIRED`).
2. **Stale WebSocket after flat move-out or deactivation:** A resident keeps a tab open after being deactivated or removed from a flat's `user_flats`. Outbound interceptor re-checks DB membership + JWT `exp` and drops future events immediately.
3. **Client topic spoofing & prefix-match bypass:** A resident attempts `SUBSCRIBE` to `/topic/flats/10/visitors` while owning flat `1`, uses wildcards (`/topic/flats/*/visitors`), or tries `SEND` to forge `visitor.approved` on `/topic/gates/1/visitors`. All fail closed with `MessageDeliveryException`.
4. **Silent expiry gap between scheduler ticks:** A resident submits Approve after `expiresAt` has passed but before the scheduler's next poll tick. Decision SQL checks `v.expiresAt > :now`, refuses with `409 VISITOR_EXPIRED`, and triggers no approval.
5. **Transaction rollback leaking live events:** A DB error rolls back visitor creation or decision. Events publish strictly in `TransactionSynchronization.afterCommit()` so no client ever receives phantom updates.

## File Structure

### Backend (`backend/`)
- Modify: `backend/pom.xml` — add `spring-boot-starter-websocket`
- Modify: `backend/src/main/resources/application.yml` — add `app.visitor.*` properties
- Modify: `backend/src/main/resources/application-test.yml` — add `app.visitor.*` test defaults (`expiry-scheduler-enabled: false` for deterministic tests)
- Modify: `.env.example` — document `VISITOR_APPROVAL_TIMEOUT_SECONDS` and `VISITOR_EXPIRY_POLL_MS`
- Create: `backend/src/main/resources/db/migration/V5__visitors.sql` — `visitors` table, FKs, `CHECK`, indexes
- Modify: `backend/src/main/java/com/communityhub/flat/FlatRepository.java` — community-scoped flat query
- Modify: `backend/src/main/java/com/communityhub/flat/FlatMembershipService.java` — `getActiveFlatsInCommunity(Long communityId)` and `findActiveFlatInCommunity(Long flatId, Long communityId)`
- Create: `backend/src/main/java/com/communityhub/flat/FlatOptionDto.java` — minimal `{ id, towerCode, flatNumber, label }`
- Create: `backend/src/main/java/com/communityhub/flat/FlatController.java` — `GET /api/v1/flats` (`GUARD` only)
- Modify: `backend/src/main/java/com/communityhub/auth/JwtService.java` — add `parseTokenWithExpiry(String token)` returning `ParsedToken(AuthenticatedUser user, Instant expiresAt)`
- Modify: `backend/src/main/java/com/communityhub/auth/SecurityConfig.java` — permit exact `/ws` handshake path only; validate non-wildcard allowed origins
- Create: `backend/src/main/java/com/communityhub/visitor/VisitorStatus.java` — `PENDING`, `APPROVED`, `REJECTED`, `EXPIRED_NO_REPLY`
- Create: `backend/src/main/java/com/communityhub/visitor/VisitorDecision.java` — `APPROVE`, `REJECT`
- Create: `backend/src/main/java/com/communityhub/visitor/VisitorProperties.java` — validated timeout & poll settings
- Create: `backend/src/main/java/com/communityhub/visitor/SchedulingConfig.java` — `@EnableScheduling` gated by `app.visitor.expiry-scheduler-enabled`
- Create: `backend/src/main/java/com/communityhub/visitor/VisitorEntity.java`
- Create: `backend/src/main/java/com/communityhub/visitor/VisitorRepository.java` — atomic conditional `UPDATE`s and community/flat queries
- Create: `backend/src/main/java/com/communityhub/visitor/CreateVisitorRequest.java`
- Create: `backend/src/main/java/com/communityhub/visitor/VisitorDecisionRequest.java`
- Create: `backend/src/main/java/com/communityhub/visitor/VisitorDto.java`
- Create: `backend/src/main/java/com/communityhub/visitor/VisitorEventDto.java` — minimized WS envelope (`eventId`, `eventType`, `version`, `occurredAt`, `payload`)
- Create: `backend/src/main/java/com/communityhub/visitor/VisitorEventPublisher.java` — publishes strictly after commit to `/topic/flats/{flatId}/visitors` and `/topic/gates/{communityId}/visitors`
- Create: `backend/src/main/java/com/communityhub/visitor/VisitorService.java`
- Create: `backend/src/main/java/com/communityhub/visitor/VisitorExpiryScheduler.java`
- Create: `backend/src/main/java/com/communityhub/visitor/VisitorController.java`
- Create: `backend/src/main/java/com/communityhub/visitor/WebSocketAuthPrincipal.java` — wraps `AuthenticatedUser` + `Instant expiresAt`
- Create: `backend/src/main/java/com/communityhub/visitor/WebSocketAuthChannelInterceptor.java` — inbound & outbound security interceptors
- Create: `backend/src/main/java/com/communityhub/visitor/WebSocketConfig.java` — `/ws` STOMP endpoint + simple broker + interceptors
- Test: `backend/src/test/java/com/communityhub/visitor/VisitorPropertiesTest.java`
- Test: `backend/src/test/java/com/communityhub/visitor/VisitorSliceIntegrationTest.java` — REST, RBAC, IDOR, concurrency (`CountDownLatch`), expiry, idempotency, DB constraints
- Test: `backend/src/test/java/com/communityhub/visitor/VisitorWebSocketIntegrationTest.java` — real `RANDOM_PORT` STOMP client security & live delivery tests

### Frontend (`frontend/`)
- Modify: `frontend/package.json` + `package-lock.json` — add `@stomp/stompjs`
- Modify: `frontend/src/types.ts` — add `FlatOption`, `VisitorStatus`, `VisitorDecision`, `VisitorDto`, `VisitorEventEnvelope`
- Modify: `frontend/src/api.ts` — add `listFlats`, `createVisitor`, `listVisitors`, `decideVisitor`
- Create: `frontend/src/ws.ts` — `buildWsUrl`, `connectVisitorStream` using `@stomp/stompjs`, reconnect + cleanup
- Create: `frontend/src/components/GuardView.tsx` — mobile-first visitor registration + live list + expiry call-resident alert + countdown
- Create: `frontend/src/components/VisitorRequestsPanel.tsx` — resident visitor cards with Approve/Reject, countdown, live status
- Modify: `frontend/src/components/ResidentView.tsx` — live pending visitor alert banner above content + `Complaints` / `Visitors` tab switcher (`Complaints` remains default so existing tests pass)
- Modify: `frontend/src/components/LoginView.tsx` — update subtitle copy to mention guard/resident visitor access
- Modify: `frontend/src/App.tsx` — route `GUARD` to `GuardView`, update `Access limited` copy for `STAFF`/`COMMITTEE`
- Test: `frontend/src/App.test.tsx` — add visitor tests for Guard registration, expiry alert, Resident live banner/tab/decision/409 conflict, WS client URL helper

## Design Plan (`frontend-design` — matching existing style)

- **Palette:** Canvas `#F8FAFC` (`bg-slate-50`), surface `#FFFFFF` (`bg-white`), hairline `#E2E8F0` (`border-slate-200`), primary action `#0F766E` (`teal-700`, hover `#115E59`), ink `#0F172A` / `#475569`, pending `#FFFBEB`/`#92400E` (`amber`), approved `#ECFDF5`/`#065F46` (`emerald`), rejected `#FEF2F2`/`#991B1B` (`red`), expired-no-reply `#FFF1F2`/`#9F1239` with `#FECDD3` border (`rose`).
- **Typography:** Existing system sans-serif stack, sentence case throughout new visitor UI (no all-caps eyebrows, no middot-stuffed meta strings), clear weight hierarchy (`text-lg font-bold` header, `text-base font-semibold` card/section title, `text-sm`/`text-xs` body and meta).
- **Layout (360px → 1440px, left-aligned single column `max-w-3xl` / `max-w-4xl`):**
  ```text
  GUARD (mobile gate desk)                RESIDENT (phone or desktop)
  +----------------------------------+    +----------------------------------+
  | CommunityHub gate   (Live) [Out] |    | CommunityHub · Resident    [Out] |
  +----------------------------------+    +----------------------------------+
  | Register visitor                 |    | [!] Visitor waiting: Ravi for    |
  | [Visitor name                  ] |    |     Delivery · A-101    3:42     |
  | [Purpose                       ] |    |     [  Approve  ] [   Reject  ]  |
  | (Guest) (Delivery) (Cab)         |    +----------------------------------+
  | [Flat: A-101                  v] |    | [Complaints]  [Visitors (1)]     |
  | [       Register visitor       ] |    +----------------------------------+
  +----------------------------------+    | (Active tab content below)       |
  | Recent visitor requests          |    |                                  |
  | Ravi · Delivery · A-101  Waiting |    |                                  |
  | Expires in 3:42                  |    |                                  |
  |                                  |    |                                  |
  | Priya · Guest · B-202    Expired |    |                                  |
  | [!] No reply — call the resident |    |                                  |
  +----------------------------------+    +----------------------------------+
  ```
- **Interaction & restraint:** `min-h-[44px]` on all buttons, chips, and inputs; status always shown with text + color; one calm live-status dot (`Live` / `Reconnecting`); zero decorative animations; `role="alert"` on errors and expired call-resident notices; `role="status"` on successful actions and live updates.

---

### Task 1: Flyway Migration, Config Validation & Guard Flat Lookup

**Files:**
- Create: `backend/src/main/resources/db/migration/V5__visitors.sql`
- Create: `backend/src/main/java/com/communityhub/visitor/VisitorProperties.java`
- Create: `backend/src/main/java/com/communityhub/visitor/SchedulingConfig.java`
- Create: `backend/src/main/java/com/communityhub/flat/FlatOptionDto.java`
- Create: `backend/src/main/java/com/communityhub/flat/FlatController.java`
- Modify: `backend/src/main/java/com/communityhub/flat/FlatRepository.java`
- Modify: `backend/src/main/java/com/communityhub/flat/FlatMembershipService.java`
- Modify: `backend/src/main/resources/application.yml`
- Modify: `backend/src/main/resources/application-test.yml`
- Modify: `.env.example`
- Test: `backend/src/test/java/com/communityhub/visitor/VisitorPropertiesTest.java`

**Interfaces:**
- Produces:
  - `visitors` table with columns `id`, `community_id`, `flat_id`, `visitor_name`, `purpose`, `status`, `logged_by_guard_id`, `decided_by_user_id`, `decided_at`, `expires_at`, `expired_at`, `version`, `created_at`, `updated_at` and `chk_visitors_status CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'EXPIRED_NO_REPLY'))`.
  - `VisitorProperties(long approvalTimeoutSeconds, long expiryPollMs)` validating `5 <= approvalTimeoutSeconds <= 86400` and `expiryPollMs >= 500`.
  - `FlatOptionDto(Long id, String towerCode, String flatNumber, String label)`.
  - `FlatMembershipService.getActiveFlatsInCommunity(Long communityId): List<FlatEntity>` and `findActiveFlatInCommunity(Long flatId, Long communityId): Optional<FlatEntity>`.
  - `GET /api/v1/flats` (`GUARD` role only, returns `List<FlatOptionDto>` for caller's community, status != `'INACTIVE'`).

- [ ] **Step 1: Write `VisitorPropertiesTest` asserting valid bounds and rejection of `0`, negative, too-small, and too-large timeout/poll values.**
- [ ] **Step 2: Run `mvn -f backend/pom.xml test -Dtest=VisitorPropertiesTest` and verify it fails (class missing).**
- [ ] **Step 3: Create `V5__visitors.sql`, `VisitorProperties`, `SchedulingConfig`, `FlatOptionDto`, `FlatController`; update `FlatRepository`, `FlatMembershipService`, `application.yml`, `application-test.yml`, `.env.example`.**
- [ ] **Step 4: Run `mvn -f backend/pom.xml test -Dtest=VisitorPropertiesTest` and verify it passes.**

---

### Task 2: Visitor Domain, Atomic State Transitions, Expiry Scheduler & REST Tests

**Files:**
- Create: `backend/src/main/java/com/communityhub/visitor/VisitorStatus.java`
- Create: `backend/src/main/java/com/communityhub/visitor/VisitorDecision.java`
- Create: `backend/src/main/java/com/communityhub/visitor/VisitorEntity.java`
- Create: `backend/src/main/java/com/communityhub/visitor/VisitorRepository.java`
- Create: `backend/src/main/java/com/communityhub/visitor/CreateVisitorRequest.java`
- Create: `backend/src/main/java/com/communityhub/visitor/VisitorDecisionRequest.java`
- Create: `backend/src/main/java/com/communityhub/visitor/VisitorDto.java`
- Create: `backend/src/main/java/com/communityhub/visitor/VisitorEventDto.java`
- Create: `backend/src/main/java/com/communityhub/visitor/VisitorEventPublisher.java` (interface with no-op default or bean wired in Task 3)
- Create: `backend/src/main/java/com/communityhub/visitor/VisitorService.java`
- Create: `backend/src/main/java/com/communityhub/visitor/VisitorExpiryScheduler.java`
- Create: `backend/src/main/java/com/communityhub/visitor/VisitorController.java`
- Test: `backend/src/test/java/com/communityhub/visitor/VisitorSliceIntegrationTest.java`

**Interfaces:**
- Consumes: `AuthService.getActiveUserReference`, `FlatMembershipService`, `IdempotencyService`, `VisitorProperties`, `Clock`, `PageResponse`.
- Produces:
  - `POST /api/v1/visitors` (`GUARD`, optional `Idempotency-Key`, body `{ flatId, visitorName, purpose }`) -> `201 VisitorDto`.
  - `GET /api/v1/visitors?status=&page=0&size=20` (`GUARD` sees community gate list; `RESIDENT` sees only own active flats) -> `200 PageResponse<VisitorDto>`.
  - `GET /api/v1/visitors/{id}` (`GUARD` community-scoped, `RESIDENT` own flat only, `404` otherwise) -> `200 VisitorDto`.
  - `PATCH /api/v1/visitors/{id}/decision` (`RESIDENT` own flat only, body `{ decision: "APPROVE" | "REJECT" }`) -> `200 VisitorDto` or `409 VISITOR_ALREADY_DECIDED` / `409 VISITOR_EXPIRED` or `404 NOT_FOUND`.
  - `VisitorDto(Long id, Long communityId, Long flatId, String flatLabel, String visitorName, String purpose, VisitorStatus status, Instant expiresAt, Instant decidedAt, Instant expiredAt, String actionHint, Integer version, Instant createdAt, Instant updatedAt)`.
  - `VisitorExpiryScheduler.runExpirySweep()` calling `VisitorService.expireOverdueVisitors(): int`.
  - `VisitorEventPublisher.publishAfterCommit(String eventType, VisitorDto dto)` invoked only inside `TransactionSynchronization.afterCommit()` (or immediately if no sync active in unit tests).

- [ ] **Step 1: Write `VisitorSliceIntegrationTest` covering:**
  - `GUARD` lists own-community flats via `GET /api/v1/flats` (`RESIDENT`/`ADMIN`/`STAFF`/`COMMITTEE` get `403`).
  - `GUARD` registers visitor (`201 PENDING`, `expiresAt = createdAt + timeout`), rejects blank/oversized fields (`400`), rejects foreign-community/inactive/missing flat (`404`), deduplicates via `Idempotency-Key`.
  - Non-guard roles cannot `POST /api/v1/visitors` (`403`).
  - Resident of `A-101` sees and approves/rejects `A-101` visitor; resident of `B-202` does NOT see it in list and gets `404` on `GET /{id}` and `PATCH /{id}/decision`.
  - `GUARD`, `STAFF`, `COMMITTEE`, `ADMIN` cannot call `PATCH /api/v1/visitors/{id}/decision` (`403`).
  - **Concurrent decision race** (non-`@Transactional` test using `TransactionTemplate` + 2 threads + `CountDownLatch` on two residents of the same flat): one returns `200`, the other returns `409 VISITOR_ALREADY_DECIDED`, DB holds the single winning decision and `version = 1`.
  - **Expiry sweep & gap protection:** `expireOverdueVisitors()` transitions overdue `PENDING` to `EXPIRED_NO_REPLY` with `actionHint = "No reply received. Call the resident to confirm entry."`; deciding after `expiresAt` even before the scheduler runs returns `409 VISITOR_EXPIRED`; deciding an already-expired visitor returns `409 VISITOR_EXPIRED`.
  - DB `chk_visitors_status` rejects invalid status string.
  - Community isolation for guards across two communities.
- [ ] **Step 2: Run `mvn -f backend/pom.xml test -Dtest=VisitorSliceIntegrationTest` and verify it fails.**
- [ ] **Step 3: Implement visitor domain entities, repository with atomic conditional `UPDATE`s, DTOs, service, scheduler, controller, and `afterCommit` publisher contract.**
- [ ] **Step 4: Run `mvn -f backend/pom.xml test -Dtest=VisitorSliceIntegrationTest` and verify it passes (and run against real MySQL 8 too).**

---

### Task 3: Hardened WebSocket / STOMP Layer & Live Delivery Tests

**Files:**
- Modify: `backend/pom.xml` — add `spring-boot-starter-websocket`
- Modify: `backend/src/main/java/com/communityhub/auth/JwtService.java` — add `ParsedToken(AuthenticatedUser user, Instant expiresAt)` and `parseTokenWithExpiry(String token)` (reuse inside `parseToken`)
- Modify: `backend/src/main/java/com/communityhub/auth/SecurityConfig.java` — permit exact `/ws` only; extract origin parser rejecting blank/`*` entries
- Create: `backend/src/main/java/com/communityhub/visitor/WebSocketAuthPrincipal.java`
- Create: `backend/src/main/java/com/communityhub/visitor/WebSocketAuthChannelInterceptor.java`
- Create: `backend/src/main/java/com/communityhub/visitor/WebSocketConfig.java`
- Create: `backend/src/main/java/com/communityhub/visitor/StompVisitorEventPublisher.java`
- Test: `backend/src/test/java/com/communityhub/visitor/VisitorWebSocketIntegrationTest.java`

**Interfaces:**
- Consumes: `JwtService.parseTokenWithExpiry`, `AuthService.resolveActivePrincipal`, `FlatMembershipService.getActiveFlatIdsForUser`, `SimpMessagingTemplate`.
- Produces:
  - Native STOMP WebSocket endpoint `/ws` with explicit `allowedOrigins` (never `*`).
  - Topics: `/topic/flats/{flatId}/visitors` (`RESIDENT` with active assignment to `flatId`) and `/topic/gates/{communityId}/visitors` (`GUARD` in `communityId`).
  - Events: `visitor.requested`, `visitor.approved`, `visitor.rejected`, `visitor.timeout` with minimized `VisitorEventDto`.
  - Inbound & outbound `ChannelInterceptor` enforcing `CONNECT` JWT, blocking all client `SEND`, exact regex `SUBSCRIBE`, and live active/expiry/flat-membership checks on outbound `MESSAGE`.

- [ ] **Step 1: Write `VisitorWebSocketIntegrationTest` (`@SpringBootTest(webEnvironment = RANDOM_PORT)` with real `WebSocketStompClient`):**
  - Unauthenticated `CONNECT` (missing/bad/expired/wrong-issuer JWT) fails and closes connection.
  - Resident `A-101` successfully subscribes to `/topic/flats/{flatA}/visitors`; subscribing to `/topic/flats/{flatB}/visitors`, `/topic/flats/*/visitors`, `/topic/flats/{flatA}/visitors/extra`, or `/topic/gates/{communityId}/visitors` is rejected.
  - Guard subscribes to `/topic/gates/{communityId}/visitors`; subscribing to another community's gate topic or any flat topic is rejected.
  - Client `SEND` to `/topic/gates/{communityId}/visitors` is rejected (no forged event reaches subscribers).
  - Live flow: Guard `POST /api/v1/visitors` delivers `visitor.requested` to both Resident `A-101` and Guard (and NOT Resident `B-202`). Resident `A-101` `PATCH /decision` delivers `visitor.approved` to both.
  - Expiry sweep delivers `visitor.timeout` with `"call the resident"` hint to Guard and Resident.
  - Deactivated resident or resident removed from `user_flats` stops receiving outbound events on an already-open socket.
- [ ] **Step 2: Add `spring-boot-starter-websocket` and run the test to verify it fails before implementation.**
- [ ] **Step 3: Implement `JwtService.parseTokenWithExpiry`, `SecurityConfig` `/ws` + strict origin guard, `WebSocketAuthPrincipal`, `WebSocketAuthChannelInterceptor`, `WebSocketConfig`, and `StompVisitorEventPublisher`.**
- [ ] **Step 4: Run `mvn -f backend/pom.xml test -Dtest=VisitorWebSocketIntegrationTest,VisitorSliceIntegrationTest,JwtServiceTest` and verify all pass.**

---

### Task 4: Frontend WebSocket Client, Guard View & Resident Visitor UI

**Files:**
- Modify: `frontend/package.json` & `frontend/package-lock.json` (`npm install @stomp/stompjs`)
- Modify: `frontend/src/types.ts`
- Modify: `frontend/src/api.ts`
- Create: `frontend/src/ws.ts`
- Create: `frontend/src/components/GuardView.tsx`
- Create: `frontend/src/components/VisitorRequestsPanel.tsx`
- Modify: `frontend/src/components/ResidentView.tsx`
- Modify: `frontend/src/components/LoginView.tsx`
- Modify: `frontend/src/App.tsx`
- Modify: `frontend/src/App.test.tsx`

**Interfaces:**
- Consumes: `GET /api/v1/flats`, `POST /api/v1/visitors`, `GET /api/v1/visitors`, `PATCH /api/v1/visitors/{id}/decision`, STOMP `/ws`.
- Produces:
  - `buildWsUrl(apiBaseUrl: string): string` converting `http://` -> `ws://`, `https://` -> `wss://`, appending `/ws`.
  - `connectVisitorStream({ token, destinations, onEvent, onStatusChange, onAuthError }): () => void` with reconnect & REST re-sync hook.
  - `GuardView`: registration form (name, purpose + quick chips, flat select), `Idempotency-Key`, live connection indicator, recent requests list, live countdown, prominent expired `"No reply — call the resident to confirm entry."` alert, pagination.
  - `ResidentView`: live pending visitor banner with Approve/Reject above the tab switcher, `Complaints` (default) and `Visitors` tabs with pending badge, full `VisitorRequestsPanel` history + live updates + graceful `409` handling.
  - `App.tsx`: `GUARD` -> `GuardView`.

- [ ] **Step 1: Add frontend unit tests in `App.test.tsx` (and/or `ws.test.ts`):**
  - `buildWsUrl` handles `http://localhost:8082` -> `ws://localhost:8082/ws`, trailing slash, `https://example.com` -> `wss://example.com/ws`.
  - `GUARD` login renders `GuardView` (replaces old `Access limited` test for `GUARD`; keep `Access limited` test for `STAFF`/`COMMITTEE`).
  - Guard registers a visitor with `Idempotency-Key`, sees it in the list, and sees the `"call the resident"` banner for an `EXPIRED_NO_REPLY` item.
  - Resident sees live pending visitor banner above `Complaints`, can switch to `Visitors` tab, Approve sends `PATCH /decision`, and a `409` shows a clear conflict notice and refreshes state.
  - Existing resident and admin complaint tests remain green.
- [ ] **Step 2: Run `npm --prefix frontend test` to confirm new tests fail before implementation.**
- [ ] **Step 3: Install `@stomp/stompjs` and implement types, API functions, `ws.ts`, `GuardView.tsx`, `VisitorRequestsPanel.tsx`, and updates to `ResidentView.tsx`, `LoginView.tsx`, `App.tsx`.**
- [ ] **Step 4: Run `npm --prefix frontend run typecheck`, `npm --prefix frontend test`, and `npm --prefix frontend run build` and verify all pass.**

---

### Task 5: End-to-End Real MySQL 8 Verification (`webapp-testing`)

- [ ] **Step 1: Run backend integration tests against real MySQL 8 (`MySQL80`) including `VisitorSliceIntegrationTest`, `VisitorWebSocketIntegrationTest`, `ComplaintSliceIntegrationTest`, and `HealthControllerTest`.**
- [ ] **Step 2: Start backend via `scripts/run-backend.ps1` on port `8082` (confirm Flyway applies `V5__visitors.sql` cleanly against real `MySQL80`). Start frontend Vite dev server.**
- [ ] **Step 3: Run Playwright (`webapp-testing`) with simultaneous browser contexts:**
  - Context 1: `guard@example.test`
  - Context 2: `resident.a101@example.test`
  - Context 3: `resident.b202@example.test` (different flat)
  - Verify:
    1. Guard registers a visitor for `A-101`.
    2. Resident `A-101` receives the pending request live (no page reload).
    3. Resident `B-202` does NOT receive it, does NOT see it on reload, and direct `GET`/`PATCH` API call for that visitor ID is refused (`404`).
    4. Resident `A-101` clicks `Approve`; Guard's screen updates live to `APPROVED` (no reload).
    5. Expiry flow verified on real MySQL 8 + port `8082` (restart backend briefly with process-scoped `VISITOR_APPROVAL_TIMEOUT_SECONDS=8` and `VISITOR_EXPIRY_POLL_MS=1000`, without modifying `.env`): Guard registers a visitor, waits ~10s, sees `"No reply — call the resident to confirm entry."` live without reload.
    6. Capture desktop + 360px mobile screenshots for `GuardView` and `ResidentView`; confirm zero console/page errors and zero horizontal scroll.
- [ ] **Step 4: Clean up synthetic Playwright test rows from local dev DB if desired (or report them clearly) and stop background test servers cleanly.**

---

### Task 6: Final Verification, Differential Security Review & Approval Gate

- [ ] **Step 1: Follow `verification-before-completion` — re-run `mvn test`, `npm run typecheck`, `npm test`, `npm run build` (and confirm real MySQL 8 tests ran cleanly).**
- [ ] **Step 2: Follow `differential-review` — review full `git diff main...HEAD` for auth/ownership, WebSocket sharp edges, SQL/race safety, secret/PII hygiene, and test coverage.**
- [ ] **Step 3: Show changed files and diff summary to user and WAIT for approval before committing, pushing `feature/visitor-approval`, and returning the PR link.**
