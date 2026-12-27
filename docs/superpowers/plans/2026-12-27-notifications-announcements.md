# Notifications, Overdue Complaint Reminders & Announcements Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add saved in-app notifications (with unread count, mark-as-read, and live WebSocket push reusing existing STOMP security), a configurable once-per-complaint overdue admin reminder scheduler, and community announcements (admin posts, residents and guards read), verified against real MySQL 8 on port `8082`.

**Architecture:** Add two new Flyway migrations (`V6__notifications.sql`, `V7__announcements.sql`) and two focused feature packages (`notification` and `announcement`). Trigger complaint and visitor notifications after commit via Spring `@TransactionalEventListener(phase = AFTER_COMMIT)` into isolated `REQUIRES_NEW` transactions so primary operations never fail and rolled-back writes never leak notifications. Extend the existing `WebSocketAuthChannelInterceptor` with an exact `/topic/users/{userId}/notifications` rule while reusing the existing `/ws` endpoint, JWT `CONNECT` guard, blocked client `SEND`, and outbound active-user/expiry checks. On the frontend, add a shared `NotificationBell` header popover and `AnnouncementsPanel`, reusing one STOMP connection per logged-in tab.

**Tech Stack:** Java 21, Spring Boot 3.4.4 (Web, Data JPA, Security, Validation, WebSocket), MySQL 8 + Flyway, React 19, Vite 6, TypeScript 5.7, Tailwind CSS 4, `@stomp/stompjs`, Vitest, Playwright (`webapp-testing`).

**Spec:** User request (`feature/notifications-announcements`), `AGENTS.md`, `docs/architecture.md`, `docs/requirements.md` (`FR-06`, `FR-11`).

## Global Constraints

- Follow `AGENTS.md`: controllers stay thin; logic in services; return DTOs, never entities; check role AND ownership on every endpoint; validate all input; one `ErrorResponse` format; schema changes only via new Flyway migrations; no secrets or real resident data in Git; `.env.example` kept current.
- Real MySQL 8 verification is mandatory on backend port `8082` via `scripts/run-backend.ps1` (H2 MySQL mode is for fast unit/CI checks only).
- Branch: `feature/notifications-announcements` created from pulled `origin/main` (`4fa6db6`, which includes PR #5 `feature/visitor-approval`).
- Scope discipline: implement **only** (1) saved in-app notifications with unread count and mark-as-read for new complaints, complaint status changes, and visitor requests over existing WebSocket security, (2) configurable scheduled reminder notifying admin once per overdue open complaint, and (3) announcements where admin posts and residents/guards read. **No email, SMS, push, or AI.** Do not add announcement edit/delete/expiry/audience filters or notification preferences (list as future ideas only).
- Do not commit until the user approves after showing test results and diff.
- Authorization policy note for review: `PATCH /api/v1/notifications/{id}/read` returns **`404 NOT_FOUND`** for another user's notification (matching existing `ComplaintService` and `VisitorService` IDOR-safe policy so users cannot probe other users' notification IDs). Confirm if `403` is preferred instead.
- `sharp-edges` constraints:
  - Fail fast at startup on invalid reminder config: `app.complaint.overdue-hours` in `[1, 720]` (default `24`), `app.complaint.reminder-poll-ms` `>= 1000` (default `60000`).
  - Gate `Notification` queries strictly by JWT-derived `(communityId, userId)` — never accept `recipientUserId` or `communityId` from request params/body.
  - Reuse existing `/ws` STOMP security: exact regex `^/topic/users/([1-9][0-9]*)/notifications$` permitting only `Objects.equals(userId, active.userId())`; wildcards (`*`, `#`), leading zeros, extra segments, and other users' IDs fail closed with `MessageDeliveryException`; outbound re-checks active user and JWT `exp`.
  - Guarantee once-per-complaint overdue reminders via **both** atomic conditional SQL (`overdue_reminded_at IS NULL`) without incrementing `complaints.version` **and** DB unique constraint `uk_notifications_recipient_dedupe (recipient_user_id, dedupe_key)`.
  - If no active `ADMIN` exists when a complaint is overdue, leave `overdue_reminded_at` `NULL` so an admin added later still receives the reminder.
  - Render announcement and notification text as plain React text only (never `dangerouslySetInnerHTML`).
  - Trim and validate all inputs (`title <= 140`, `body <= 2000`, non-blank).

## Review Focus

1. **Cross-user & cross-community notification isolation:** User B lists notifications, fetches unread count, calls `PATCH /api/v1/notifications/{idA}/read`, or subscribes to `/topic/users/{userA}/notifications`. REST returns only B's rows/count, mark-read returns `404` leaving A's notification unread, and STOMP rejects the subscription.
2. **Overdue reminder idempotency & version safety:** Reminder scheduler runs twice (or concurrently on two threads) for an overdue open complaint, and an admin subsequently edits that complaint using its previously loaded `version`. Exactly one reminder is created per admin, no duplicate rows exist even on retry, and the admin's `PATCH /api/v1/complaints/{id}` succeeds with `200` (no spurious `409` from `version` bump).
3. **Closed/resolved complaints & non-status updates don't spam:** A complaint older than `overdue-hours` that is already `RESOLVED` or `CLOSED` triggers zero reminders. An admin updating only `category`, `urgency`, or `resolutionNotes` (same status) creates zero `COMPLAINT_STATUS_CHANGED` notifications.
4. **Transaction rollback & notification fault isolation:** A failed/rolled-back complaint or visitor write produces zero notifications and zero WS frames. If notification persistence throws an error during `afterCommit`, the primary complaint/visitor endpoint still succeeds.
5. **Announcement RBAC, ordering & XSS safety:** `RESIDENT`, `GUARD`, `STAFF`, `COMMITTEE` get `403` on `POST /api/v1/announcements`; `STAFF` and `COMMITTEE` get `403` on `GET /api/v1/announcements`; `EMERGENCY` announcements always sort above newer `GENERAL` notices; `<script>alert(1)</script>` text renders literally without executing.

## File Structure

### Backend (`backend/`)
- Create: `backend/src/main/resources/db/migration/V6__notifications.sql` — `notifications` table + `complaints.overdue_reminded_at` column + indexes + checks
- Create: `backend/src/main/resources/db/migration/V7__announcements.sql` — `announcements` table + indexes + check
- Modify: `backend/src/main/resources/application.yml` — add `app.complaint.overdue-hours`, `app.complaint.reminder-poll-ms`, `app.complaint.reminder-scheduler-enabled`
- Modify: `backend/src/main/resources/application-test.yml` — add test defaults (`reminder-scheduler-enabled: false`)
- Modify: `.env.example` — document `COMPLAINT_OVERDUE_HOURS`, `COMPLAINT_REMINDER_POLL_MS`
- Modify: `backend/src/main/java/com/communityhub/auth/UserRepository.java` — add `findByCommunity_IdAndRoleAndActiveTrue(Long communityId, Role role)`
- Modify: `backend/src/main/java/com/communityhub/auth/AuthService.java` — expose `getActiveUsersByRole(Long communityId, Role role)`
- Modify: `backend/src/main/java/com/communityhub/flat/UserFlatRepository.java` — add `findActiveResidentUserIdsByFlatIdAndCommunityId(Long flatId, Long communityId, Role role)`
- Modify: `backend/src/main/java/com/communityhub/flat/FlatMembershipService.java` — expose `getActiveResidentUserIdsForFlat(Long flatId, Long communityId)`
- Create: `backend/src/main/java/com/communityhub/notification/NotificationType.java` — `COMPLAINT_CREATED`, `COMPLAINT_STATUS_CHANGED`, `COMPLAINT_OVERDUE_REMINDER`, `VISITOR_REQUESTED`
- Create: `backend/src/main/java/com/communityhub/notification/NotificationReferenceType.java` — `COMPLAINT`, `VISITOR`
- Create: `backend/src/main/java/com/communityhub/notification/NotificationEntity.java`
- Create: `backend/src/main/java/com/communityhub/notification/NotificationRepository.java`
- Create: `backend/src/main/java/com/communityhub/notification/NotificationDto.java`
- Create: `backend/src/main/java/com/communityhub/notification/UnreadCountDto.java`
- Create: `backend/src/main/java/com/communityhub/notification/MarkAllReadResponse.java`
- Create: `backend/src/main/java/com/communityhub/notification/NotificationEventDto.java`
- Create: `backend/src/main/java/com/communityhub/notification/NotificationEventPublisher.java`
- Create: `backend/src/main/java/com/communityhub/notification/StompNotificationEventPublisher.java`
- Create: `backend/src/main/java/com/communityhub/notification/NotificationService.java`
- Create: `backend/src/main/java/com/communityhub/notification/NotificationController.java`
- Create: `backend/src/main/java/com/communityhub/notification/DomainNotificationEvents.java` — `ComplaintCreatedEvent`, `ComplaintStatusChangedEvent`, `VisitorRequestedEvent`
- Create: `backend/src/main/java/com/communityhub/notification/NotificationEventListener.java` — `@TransactionalEventListener(phase = AFTER_COMMIT)` handlers
- Modify: `backend/src/main/java/com/communityhub/visitor/WebSocketAuthChannelInterceptor.java` — add `USER_NOTIFICATIONS_TOPIC_PATTERN` authorizing only own `userId`
- Modify: `backend/src/main/java/com/communityhub/visitor/VisitorService.java` — publish `VisitorRequestedEvent` when a visitor is created
- Modify: `backend/src/main/java/com/communityhub/complaint/ComplaintEntity.java` — map `overdueRemindedAt` (`@Column(name = "overdue_reminded_at")`)
- Modify: `backend/src/main/java/com/communityhub/complaint/ComplaintRepository.java` — add overdue scan query + atomic `markOverdueRemindedIfUnset` (`@Modifying` JPQL without touching `version`)
- Modify: `backend/src/main/java/com/communityhub/complaint/ComplaintService.java` — publish `ComplaintCreatedEvent` and `ComplaintStatusChangedEvent` (only when status changes)
- Create: `backend/src/main/java/com/communityhub/complaint/ComplaintReminderProperties.java` — validated `overdueHours`, `reminderPollMs`
- Create: `backend/src/main/java/com/communityhub/complaint/ComplaintReminderSchedulingConfig.java` — `@EnableScheduling` gated by `app.complaint.reminder-scheduler-enabled`
- Create: `backend/src/main/java/com/communityhub/complaint/ComplaintReminderService.java` — once-per-complaint overdue scan and admin notification
- Create: `backend/src/main/java/com/communityhub/complaint/ComplaintReminderScheduler.java` — `@Scheduled` trigger
- Create: `backend/src/main/java/com/communityhub/announcement/AnnouncementCategory.java` — `GENERAL`, `MAINTENANCE`, `MEETING`, `EMERGENCY`
- Create: `backend/src/main/java/com/communityhub/announcement/AnnouncementEntity.java`
- Create: `backend/src/main/java/com/communityhub/announcement/AnnouncementRepository.java`
- Create: `backend/src/main/java/com/communityhub/announcement/CreateAnnouncementRequest.java`
- Create: `backend/src/main/java/com/communityhub/announcement/AnnouncementDto.java`
- Create: `backend/src/main/java/com/communityhub/announcement/AnnouncementService.java`
- Create: `backend/src/main/java/com/communityhub/announcement/AnnouncementController.java`
- Test: `backend/src/test/java/com/communityhub/complaint/ComplaintReminderPropertiesTest.java`
- Test: `backend/src/test/java/com/communityhub/notification/NotificationSliceIntegrationTest.java`
- Test: `backend/src/test/java/com/communityhub/notification/NotificationWebSocketIntegrationTest.java`
- Test: `backend/src/test/java/com/communityhub/announcement/AnnouncementSliceIntegrationTest.java`

### Frontend (`frontend/`)
- Modify: `frontend/src/types.ts` — add `NotificationType`, `NotificationReferenceType`, `NotificationDto`, `UnreadCountDto`, `MarkAllReadResponse`, `NotificationEventEnvelope`, `AnnouncementCategory`, `AnnouncementDto`, category helpers
- Modify: `frontend/src/api.ts` — add `listNotifications`, `fetchUnreadNotificationCount`, `markNotificationRead`, `markAllNotificationsRead`, `listAnnouncements`, `createAnnouncement`
- Modify: `frontend/src/ws.ts` — add reusable `connectStompDestinations` (single socket per tab with per-destination handlers); keep `connectVisitorStream` compatible
- Create: `frontend/src/components/NotificationBell.tsx` — accessible bell badge + popover/mobile-friendly panel, live WS updates + REST re-sync, mark read / mark all read
- Create: `frontend/src/components/AnnouncementsPanel.tsx` — role-aware list (emergency pinned first) + admin post form
- Modify: `frontend/src/components/AdminView.tsx` — add `NotificationBell` in header + `Complaints` (default) / `Announcements` tabs
- Modify: `frontend/src/components/ResidentView.tsx` — add `NotificationBell` in header + `Announcements` tab, reuse single WS connection for flat visitor + user notification topics
- Modify: `frontend/src/components/GuardView.tsx` — add `NotificationBell` in header + `Visitors` (default) / `Announcements` tabs, reuse single WS connection for gate visitor + user notification topics
- Test: `frontend/src/App.test.tsx` — add unit tests for notifications bell/panel, mark-read, announcements admin post + resident/guard read

## Design Plan (`frontend-design` — matching CommunityHub)

- **Palette:**
  - Canvas `#F8FAFC` (`slate-50`), card surface `#FFFFFF`, hairline border `#E2E8F0` (`slate-200`)
  - Primary action & unread dot `#0F766E` (`teal-700`, hover `#115E59`), unread surface tint `#F0FDFA` (`teal-50/70`)
  - Text ink `#0F172A` (`slate-900`), muted ink `#475569` (`slate-600`)
  - Emergency announcement `#FFF1F2` / `#9F1239` with `#FECDD3` border (`rose`), Maintenance & overdue reminder `#FFFBEB` / `#92400E` (`amber`), Meeting `#EFF6FF` / `#1E40AF` (`blue`), General `#F1F5F9` / `#334155` (`slate`)
- **Typography:** Existing system sans-serif stack, sentence case throughout new UI (no all-caps eyebrows, no middot-stuffed strings). Clear scale: `text-base font-semibold` panel title, `text-sm font-semibold` item title, `text-sm` body (`max-w-[65ch]`), `text-xs` timestamps/labels.
- **Layout (360px -> 1440px, left-aligned):**
  ```text
  Header (Admin / Resident / Guard):
  +------------------------------------------------------+
  | CommunityHub · Role             [Bell (2)] [Sign out]|
  +------------------------------------------------------+
                                    |
                                    v (Popover on desktop; full-width card on 360px)
  +------------------------------------------+
  | Notifications              [Mark all read]|
  +------------------------------------------+
  | ● New complaint: Kitchen tap dripping    |
  |   A-101 · High · Plumbing · 2 min ago    |
  |                              [Mark read] |
  +------------------------------------------+
  |   Reminder: Lobby light open over 24h    |
  |   B-202 · Low · Electrical · 1 hr ago    |
  +------------------------------------------+

  Announcements tab:
  +------------------------------------------------------+
  | Post announcement (ADMIN only)                       |
  | [Title                                             ] |
  | [Category: General v]                                |
  | [Message                                           ] |
  | [Post announcement]                                  |
  +------------------------------------------------------+
  | [Emergency] Water shutdown tomorrow morning          |
  | Tanks will be cleaned from 9 AM to 12 PM.            |
  | Posted by Demo Admin · Dec 27                        |
  +------------------------------------------------------+
  | [General] Weekend parking maintenance                |
  | ...                                                  |
  +------------------------------------------------------+
  ```
- **Restraint & accessibility:** `min-h-[44px]` touch targets on bell, mark-read, tabs, and form controls; `aria-expanded` / `aria-haspopup` / `Escape` close on notification panel; status/category conveyed by text + color; plain text `whitespace-pre-wrap break-words` on announcement bodies.

---

### Task 1: Flyway Migrations, Config Validation & Recipient Lookup Ports

**Files:**
- Create: `backend/src/main/resources/db/migration/V6__notifications.sql`
- Create: `backend/src/main/resources/db/migration/V7__announcements.sql`
- Create: `backend/src/main/java/com/communityhub/complaint/ComplaintReminderProperties.java`
- Create: `backend/src/main/java/com/communityhub/complaint/ComplaintReminderSchedulingConfig.java`
- Modify: `backend/src/main/java/com/communityhub/complaint/ComplaintEntity.java`
- Modify: `backend/src/main/java/com/communityhub/auth/UserRepository.java`
- Modify: `backend/src/main/java/com/communityhub/auth/AuthService.java`
- Modify: `backend/src/main/java/com/communityhub/flat/UserFlatRepository.java`
- Modify: `backend/src/main/java/com/communityhub/flat/FlatMembershipService.java`
- Modify: `backend/src/main/resources/application.yml`
- Modify: `backend/src/main/resources/application-test.yml`
- Modify: `.env.example`
- Test: `backend/src/test/java/com/communityhub/complaint/ComplaintReminderPropertiesTest.java`

**Interfaces:**
- Produces:
  - `notifications` table: `id`, `community_id`, `recipient_user_id`, `type`, `title`, `message`, `reference_type`, `reference_id`, `dedupe_key`, `is_read`, `read_at`, `created_at`, `uk_notifications_recipient_dedupe (recipient_user_id, dedupe_key)`, `chk_notifications_type`, `chk_notifications_ref_type`.
  - `complaints.overdue_reminded_at DATETIME(3) NULL` + `idx_complaints_overdue_scan (status, overdue_reminded_at, created_at)`.
  - `announcements` table: `id`, `community_id`, `created_by_user_id`, `title`, `body`, `category`, `created_at`, `updated_at`, `chk_announcements_category`.
  - `ComplaintReminderProperties(int overdueHours, long reminderPollMs)` validating `1 <= overdueHours <= 720` and `reminderPollMs >= 1000`.
  - `AuthService.getActiveUsersByRole(Long communityId, Role role): List<UserEntity>`.
  - `FlatMembershipService.getActiveResidentUserIdsForFlat(Long flatId, Long communityId): List<Long>`.

- [ ] **Step 1: Write `ComplaintReminderPropertiesTest` asserting valid bounds and rejecting `0`, negative, `> 720` hours, and `< 1000` ms poll intervals.**
- [ ] **Step 2: Run `mvn -f backend/pom.xml test -Dtest=ComplaintReminderPropertiesTest` and confirm failure (class missing).**
- [ ] **Step 3: Create `V6__notifications.sql`, `V7__announcements.sql`, `ComplaintReminderProperties`, `ComplaintReminderSchedulingConfig`; update `ComplaintEntity`, `UserRepository`, `AuthService`, `UserFlatRepository`, `FlatMembershipService`, `application.yml`, `application-test.yml`, and `.env.example`.**
- [ ] **Step 4: Run `mvn -f backend/pom.xml test -Dtest=ComplaintReminderPropertiesTest` and confirm pass.**

---

### Task 2: Notification Module, Event Triggers & Overdue Complaint Reminder

**Files:**
- Create: `backend/src/main/java/com/communityhub/notification/NotificationType.java`
- Create: `backend/src/main/java/com/communityhub/notification/NotificationReferenceType.java`
- Create: `backend/src/main/java/com/communityhub/notification/NotificationEntity.java`
- Create: `backend/src/main/java/com/communityhub/notification/NotificationRepository.java`
- Create: `backend/src/main/java/com/communityhub/notification/NotificationDto.java`
- Create: `backend/src/main/java/com/communityhub/notification/UnreadCountDto.java`
- Create: `backend/src/main/java/com/communityhub/notification/MarkAllReadResponse.java`
- Create: `backend/src/main/java/com/communityhub/notification/NotificationEventDto.java`
- Create: `backend/src/main/java/com/communityhub/notification/NotificationEventPublisher.java`
- Create: `backend/src/main/java/com/communityhub/notification/StompNotificationEventPublisher.java`
- Create: `backend/src/main/java/com/communityhub/notification/NotificationService.java`
- Create: `backend/src/main/java/com/communityhub/notification/NotificationController.java`
- Create: `backend/src/main/java/com/communityhub/notification/DomainNotificationEvents.java`
- Create: `backend/src/main/java/com/communityhub/notification/NotificationEventListener.java`
- Modify: `backend/src/main/java/com/communityhub/visitor/WebSocketAuthChannelInterceptor.java`
- Modify: `backend/src/main/java/com/communityhub/visitor/VisitorService.java`
- Modify: `backend/src/main/java/com/communityhub/complaint/ComplaintRepository.java`
- Modify: `backend/src/main/java/com/communityhub/complaint/ComplaintService.java`
- Create: `backend/src/main/java/com/communityhub/complaint/ComplaintReminderService.java`
- Create: `backend/src/main/java/com/communityhub/complaint/ComplaintReminderScheduler.java`
- Test: `backend/src/test/java/com/communityhub/notification/NotificationSliceIntegrationTest.java`
- Test: `backend/src/test/java/com/communityhub/notification/NotificationWebSocketIntegrationTest.java`

**Interfaces:**
- Consumes: `AuthService.getActiveUsersByRole`, `AuthService.getActiveUserReference`, `FlatMembershipService.getActiveResidentUserIdsForFlat`, `ComplaintReminderProperties`, `Clock`, `SimpMessagingTemplate`.
- Produces:
  - `GET /api/v1/notifications?unreadOnly=false&page=0&size=20` -> `200 PageResponse<NotificationDto>`
  - `GET /api/v1/notifications/unread-count` -> `200 UnreadCountDto`
  - `PATCH /api/v1/notifications/{id}/read` -> `200 NotificationDto` (idempotent; `404` for foreign/missing)
  - `POST /api/v1/notifications/read-all` -> `200 MarkAllReadResponse(int markedReadCount, long unreadCount)`
  - STOMP destination `/topic/users/{userId}/notifications` secured by `WebSocketAuthChannelInterceptor` (exact own `userId` only).
  - `ComplaintReminderScheduler.runReminderSweep()` calling `ComplaintReminderService.sendOverdueReminders(): int`.

- [ ] **Step 1: Write `NotificationSliceIntegrationTest` (non-`@Transactional`, using `TransactionTemplate` so `AFTER_COMMIT` fires realistically) covering:**
  - Creating a complaint notifies all active `ADMIN` users in that community (and NOT admins in another community, residents, or guards).
  - Updating complaint status notifies active residents of that flat; updating only category/urgency/notes with unchanged status creates zero notifications.
  - Guard creating a visitor notifies active residents of that flat (and NOT residents of other flats).
  - Unread count, pagination, `unreadOnly=true`, `PATCH /{id}/read` idempotency, and `POST /read-all` scoping strictly to caller.
  - Cross-user isolation: user B cannot see user A's notification in list, unread count excludes A's, and `PATCH /{idA}/read` returns `404` leaving A's row unread.
  - Overdue complaint reminder: backdated `OPEN` and `IN_PROGRESS` complaints trigger **one** reminder per admin; running sweep a second time (and concurrently on 2 threads with `CountDownLatch`) creates zero duplicates; `RESOLVED`/`CLOSED` complaints and recent complaints trigger zero reminders; `complaints.version` is NOT incremented (subsequent admin `PATCH` with prior `version` succeeds with `200`); zero-admin community leaves `overdue_reminded_at` `NULL`.
  - Rolled-back complaint creation creates zero notifications.
  - DB `chk_notifications_type` and `uk_notifications_recipient_dedupe` enforce constraints.
- [ ] **Step 2: Write `NotificationWebSocketIntegrationTest` (`RANDOM_PORT` + `WebSocketStompClient`) covering:**
  - User A subscribes to `/topic/users/{userA}/notifications` and receives live `NotificationEventDto` (with updated `unreadCount`) on complaint creation, status change, visitor request, and overdue reminder.
  - User B attempting to subscribe to `/topic/users/{userA}/notifications`, `/topic/users/*/notifications`, or `/topic/users/0/notifications` is rejected.
  - Client `SEND` to `/topic/users/{userA}/notifications` is rejected.
  - Deactivated user stops receiving outbound notification frames on an already-open socket.
- [ ] **Step 3: Run the new tests and confirm they fail before implementation.**
- [ ] **Step 4: Implement `notification` package, `WebSocketAuthChannelInterceptor` extension, domain event publishing in `ComplaintService` and `VisitorService`, and `ComplaintReminderService` / `ComplaintReminderScheduler`.**
- [ ] **Step 5: Run `mvn -f backend/pom.xml test -Dtest=NotificationSliceIntegrationTest,NotificationWebSocketIntegrationTest,ComplaintSliceIntegrationTest,VisitorSliceIntegrationTest,VisitorWebSocketIntegrationTest` and verify all pass.**

---

### Task 3: Announcements Backend Module

**Files:**
- Create: `backend/src/main/java/com/communityhub/announcement/AnnouncementCategory.java`
- Create: `backend/src/main/java/com/communityhub/announcement/AnnouncementEntity.java`
- Create: `backend/src/main/java/com/communityhub/announcement/AnnouncementRepository.java`
- Create: `backend/src/main/java/com/communityhub/announcement/CreateAnnouncementRequest.java`
- Create: `backend/src/main/java/com/communityhub/announcement/AnnouncementDto.java`
- Create: `backend/src/main/java/com/communityhub/announcement/AnnouncementService.java`
- Create: `backend/src/main/java/com/communityhub/announcement/AnnouncementController.java`
- Test: `backend/src/test/java/com/communityhub/announcement/AnnouncementSliceIntegrationTest.java`

**Interfaces:**
- Consumes: `AuthService.getActiveUserReference`, `IdempotencyService`, `PageResponse`.
- Produces:
  - `POST /api/v1/announcements` (`ADMIN` only, optional `Idempotency-Key`, body `{ title, body, category }`) -> `201 AnnouncementDto`.
  - `GET /api/v1/announcements?page=0&size=20` (`ADMIN`, `RESIDENT`, `GUARD` only; `STAFF`/`COMMITTEE` get `403`) -> `200 PageResponse<AnnouncementDto>` ordered `EMERGENCY` first then `createdAt DESC, id DESC`.
  - `AnnouncementDto(Long id, Long communityId, String title, String body, AnnouncementCategory category, String postedByName, Instant createdAt)`.

- [ ] **Step 1: Write `AnnouncementSliceIntegrationTest` covering:**
  - `ADMIN` creates announcement (`201`), blank/oversized fields rejected (`400`), `Idempotency-Key` deduplicates retries.
  - `RESIDENT`, `GUARD`, `STAFF`, `COMMITTEE` receive `403` on `POST /api/v1/announcements`.
  - `ADMIN`, `RESIDENT`, `GUARD` read announcements for their community (`200`); `STAFF` and `COMMITTEE` receive `403`.
  - Community isolation: announcements from community 2 are invisible to community 1.
  - Ordering: `EMERGENCY` announcement appears above newer `GENERAL` announcement.
  - DB `chk_announcements_category` rejects invalid category.
- [ ] **Step 2: Run the test and confirm failure.**
- [ ] **Step 3: Implement the `announcement` package.**
- [ ] **Step 4: Run `mvn -f backend/pom.xml test -Dtest=AnnouncementSliceIntegrationTest` and verify pass.**

---

### Task 4: Frontend Notifications Bell, Shared WS Stream & Announcements UI

**Files:**
- Modify: `frontend/src/types.ts`
- Modify: `frontend/src/api.ts`
- Modify: `frontend/src/ws.ts`
- Create: `frontend/src/components/NotificationBell.tsx`
- Create: `frontend/src/components/AnnouncementsPanel.tsx`
- Modify: `frontend/src/components/AdminView.tsx`
- Modify: `frontend/src/components/ResidentView.tsx`
- Modify: `frontend/src/components/GuardView.tsx`
- Modify: `frontend/src/App.test.tsx`

**Interfaces:**
- Consumes: `/api/v1/notifications*`, `/api/v1/announcements`, STOMP `/topic/users/{user.id}/notifications`.
- Produces:
  - `connectStompDestinations({ token, subscriptions, onStatusChange, onReconnect, onAuthError })` keeping `connectVisitorStream` unchanged in signature.
  - `NotificationBell`: header bell button + unread badge + accessible dropdown panel with mark-read, mark-all-read, loading/error/empty states, live WS update hook (`incomingEvent` prop).
  - `AnnouncementsPanel`: `canPost` flag for `ADMIN` form; read-only view for `RESIDENT` and `GUARD`; emergency pinned styling + plain text rendering.
  - Tabs: `AdminView` (`Complaints` default, `Announcements`), `ResidentView` (`Complaints` default, `Visitors`, `Announcements`), `GuardView` (`Visitors` default, `Announcements`).

- [ ] **Step 1: Add frontend unit tests in `App.test.tsx` covering:**
  - `NotificationBell` renders unread count, opens panel, marks individual notification read, marks all read.
  - `AdminView` can switch to `Announcements` and post a new announcement (with `Idempotency-Key`).
  - `ResidentView` and `GuardView` can switch to `Announcements` and see announcements read-only (no post form), with XSS payload rendered as literal text.
  - Existing complaint and visitor tests remain green.
- [ ] **Step 2: Implement types, API helpers, `connectStompDestinations`, `NotificationBell`, `AnnouncementsPanel`, and view integrations.**
- [ ] **Step 3: Run `npm --prefix frontend run typecheck`, `npm --prefix frontend test`, and `npm --prefix frontend run build` and verify all pass.**

---

### Task 5: Full Verification on Real MySQL 8 (Port 8082), `webapp-testing` & `differential-review`

- [ ] **Step 1: Run full backend Maven test suite (`mvn -f backend/pom.xml test`).**
- [ ] **Step 2: Start backend against real MySQL 8 on port `8082` via `scripts/run-backend.ps1` (verifying Flyway `V6` and `V7` apply cleanly) and frontend via Vite.**
- [ ] **Step 3: Verify via real API calls & Playwright (`webapp-testing`) against real MySQL 8:**
  - Admin, Resident A, Resident B, and Guard flows end-to-end (new complaint -> admin notification; status change -> resident A notification; visitor request -> resident A notification; overdue complaint reminder via backdated SQL row -> admin notified once, second run creates zero duplicates; announcement post by admin -> visible to resident & guard, emergency pinned).
  - Cross-user notification isolation verified against real MySQL 8 (Resident B cannot list, count, or mark-read Resident A's notification; `404`).
  - Capture desktop and 360px mobile screenshots to confirm clean responsive layout and zero horizontal overflow.
- [ ] **Step 4: Run `differential-review` on `git diff`, check for secrets/resident data, stop any temporary background servers if appropriate, and present test results + full diff summary without committing until approved.**
