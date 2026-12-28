# CommunityHub — 5 to 7 Minute Live Demo Script

This script walks through the implemented, verified CommunityHub demo on real MySQL 8 (backend port `8082`, frontend port `5173`).

---

## 1. Prerequisites & Startup (Before Presenting)

1. Ensure **MySQL 8** is running locally and `.env` (in repo root) and `frontend/.env.local` are configured (`VITE_API_BASE_URL=http://localhost:8082`).
2. Start the backend (applies Flyway `V1`–`V7` and seeds dev demo accounts when `SPRING_PROFILES_ACTIVE=dev` and `DEMO_USER_PASSWORD` is set):
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-backend.ps1
   ```
   Wait until `http://localhost:8082/api/v1/health` returns `{"status":"UP",...}`.
3. Start the frontend in a second terminal:
   ```powershell
   npm --prefix frontend run dev -- --port 5173 --strictPort
   ```
4. Open **three separate browser windows or profiles** at `http://localhost:5173` (separate profiles keep independent `sessionStorage` tokens):
   - **Window A (Desktop, ~1280px):** Admin
   - **Window B (Desktop, ~1280px):** Resident A (Flat A-101)
   - **Window C (Mobile viewport ~360px or phone-sized window):** Guard

### Demo Accounts (Emails Only)

Passwords are never stored in Git or docs; use your local `.env` `DEMO_USER_PASSWORD`:

| Role | Email | Flat |
| --- | --- | --- |
| `ADMIN` | `admin@example.test` | — |
| `RESIDENT` | `resident.a101@example.test` | `A-101` |
| `RESIDENT` *(optional isolation check)* | `resident.b202@example.test` | `B-202` |
| `GUARD` | `guard@example.test` | — |

---

## 2. Timed Walkthrough (5–7 Minutes)

### Minute 0:00–0:45 — Sign In & Live Status
- Sign in to all three windows using the emails above.
- Briefly point out:
  - **Admin** lands on `Complaints` (`Summary` + queue) with a header **notification bell** and `Announcements` tab.
  - **Resident A** sees `Flat A-101`, green `Live` WebSocket badge, notification bell, and tabs (`Complaints`, `Visitors`, `Announcements`).
  - **Guard** sees a mobile-first `Register visitor` screen, green `Live` badge, notification bell, and `Announcements` tab.

### Minute 0:45–1:45 — Resident Raises Complaint
1. In **Window B (Resident A)**, submit a complaint:
   - **Title:** `Bathroom basin leak`
   - **Category:** `Plumbing`
   - **Urgency:** `HIGH`
   - **Location:** `Bathroom`
   - **Description:** `Water dripping steadily under the basin.`
   - Click **Submit complaint**.
2. Call out: no ML/LLM guessing — residents select category and urgency directly, and every submission includes an `Idempotency-Key` so retries never duplicate tickets.

### Minute 1:45–3:00 — Admin Notification, Status Update & Summary
1. In **Window A (Admin)**, point out the notification bell badge incrementing **live** (`1 unread`).
2. Open the bell, show `New complaint: Bathroom basin leak`, click **Mark read** (badge clears), and press `Escape` to close.
3. Reload or scroll to `Bathroom basin leak` in the complaint queue.
4. Change **Status** from `OPEN` to `IN_PROGRESS`, enter **Resolution notes** (`Plumber assigned for visit.`), and click **Save changes**.
5. Point out the **Summary** card at the top: toggle **Today**, **This week**, and **This month** to show deterministic SQL counts (no AI) and `Open issues` ordered `HIGH -> MEDIUM -> LOW`.
6. Glance at **Window B (Resident A)**: the notification bell badge increments **live** with `Complaint status updated`.

### Minute 3:00–4:30 — Guard Visitor Request & Live Resident Approval
1. In **Window C (Guard mobile)**, register a visitor:
   - **Visitor name:** `Ravi Courier`
   - Tap the **Delivery** quick chip
   - **Flat:** `A-101`
   - Click **Register visitor**.
2. Point out the yellow `Waiting` status and live countdown (`Expires in 5:00`).
3. Immediately look at **Window B (Resident A)**: **without reloading**, the amber banner `Visitor waiting at the gate` appears above the tabs with **Approve** and **Reject** buttons (and `Visitors 1` badge).
4. Click **Approve** on Resident A's banner.
5. Immediately look at **Window C (Guard mobile)**: **without reloading**, the request updates live to `Approved`.
   - *Talking point:* If no reply arrives before the timeout, the backend scheduler marks the request `EXPIRED_NO_REPLY` and prompts the guard to call the resident. Concurrent Approve/Reject clicks are race-safe via conditional SQL updates (`409 Conflict` to the loser).

### Minute 4:30–5:30 — Announcements (Admin Post, Resident & Guard Read-Only)
1. In **Window A (Admin)**, switch to the **Announcements** tab.
2. Post an emergency notice:
   - **Title:** `Water tank maintenance`
   - **Category:** `Emergency`
   - **Message:** `Water supply paused tomorrow from 9 AM to 12 PM.`
   - Click **Post announcement**.
3. Switch **Window B (Resident A)** and **Window C (Guard mobile)** to **Announcements**:
   - Confirm the `Emergency` badge stands out and stays pinned above non-emergency notices.
   - Confirm neither Resident nor Guard has a post form (backend also enforces `403 Forbidden`).

### Minute 5:30–6:30 — Security & Isolation Highlights (Optional Quick Proof)
- Mention (or demonstrate in a fourth tab / API client):
  - **Wrong-role checks:** Resident/Guard cannot post announcements or read complaint summaries (`403`); Guard cannot view complaints (`403`); Admin cannot register or decide visitors (`403`).
  - **Other-flat / other-user isolation:** Logging in as `resident.b202@example.test` shows **none** of Flat `A-101`'s complaints, visitors, or notifications; direct access to A-101's IDs returns `404 Not Found` so IDs cannot be probed.
  - **WebSocket security:** Native `/ws` rejects missing/bad/expired JWTs, query-string tokens, wildcard origins, client `SEND`, and subscriptions to other flats or other users' notification topics.

---

## 3. Fallback If Live WebSocket Updates Fail

REST is always the source of truth in CommunityHub:

1. Check the header connection pill next to the notification bell (`Live` vs `Reconnecting`).
2. Refresh the affected browser tab (`F5`) or click out and back into the window (window focus triggers a REST re-sync for visitors and unread notification counts).
3. In **Resident A**, switch to the **Visitors** tab and reload to load any pending visitor request and click **Approve** / **Reject** over REST.
4. In **Admin**, reload the page to view newly submitted complaints and open the notification bell (opening the bell always fetches fresh notifications from `GET /api/v1/notifications`).
5. Mention briefly that the backend runs the same authorization checks on both REST and WebSocket, and confirm `CORS_ALLOWED_ORIGINS` in `.env` includes `http://localhost:5173`.

---

## 4. Post-Demo Cleanup Note

If you want to reset only the demo records created during the presentation, delete only those synthetic rows by their title/name or ID from `notifications`, `announcements`, `visitors`, `complaints`, and `idempotency_keys` (leaving the seeded `communities`, `flats`, `users`, and `user_flats` intact).
