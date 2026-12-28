# Neobrutalist UI Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign CommunityHub's frontend in the bold neobrutalist style of the user's reference image (2–3px black borders, hard zero-blur offset shadows, flat yellow/turquoise/purple/coral on off-white, retro window frames, heavy headings with highlighted words, press-down buttons, bold lists/tables instead of card grids, bottom navigation on phones) without changing any features, APIs, or permissions.

**Architecture:** Define shared neobrutalist CSS utility classes and tokens in `frontend/src/index.css` plus one small `NeoWindow` retro window-frame component. Roll out in two gated phases: **Phase 1** styles only `LoginView` and `AdminView` (plus `theme="neo"` on `NotificationBell` so the Admin header stays cohesive while Resident and Guard remain untouched). Pause after showing desktop and 360px screenshots for user approval. **Phase 2** (after approval) styles `ResidentView`, `GuardView`, `VisitorRequestsPanel`, `AnnouncementsPanel`, `NotificationBell` default, and `App.tsx` shell states, followed by full `webapp-testing` across all roles on real MySQL 8 (`localhost:8082`).

**Tech Stack:** React 19, Vite 6, TypeScript 5.7, Tailwind CSS 4, Playwright (`%TEMP%\pw-venv` + system Chrome).

**Spec:** User request (`feature/ui-neobrutalism`) + uploaded neobrutalism reference image + `AGENTS.md`.

## Global Constraints

- Zero changes to backend code, features, API contracts, permissions, or existing test assertions.
- Leave pre-existing local edits in `frontend/package.json` and `frontend/package-lock.json` untouched.
- Palette: off-white canvas `#F4F3EE`, white surface `#FFFFFF`, pure black `#000000` ink/borders, flat yellow `#FFE500`, turquoise `#22D3C5`, purple `#B08CFF`, coral `#FF6B6B`. No gradients, no blur shadows, no glass effects.
- Black text (`#000000`) on all bright surfaces for high contrast.
- Visible keyboard focus (`3px` solid outline / offset ring) and `>= 44px` touch targets.
- No grid of identical stat cards, no decorative icons, no emojis, no logo clutter, no filler text. Use lists/tables for complaints, visitors, and users; icons only where they help act (notification bell).
- Single responsive `<nav>` transforming from top tab bar on desktop (`sm+`) to fixed bottom navigation on phones (`< 640px`) — zero duplicate tab buttons in the DOM.
- Do not commit until the user approves.

## File Structure

### Phase 1 (Current — Login & Admin Dashboard)
- Modify: `frontend/src/index.css` — neobrutalist flat palette variables & tactile button/input/highlight classes
- Create: `frontend/src/components/NeoWindow.tsx` — retro desktop window frame with colored title bar & square chrome boxes
- Modify: `frontend/src/components/NotificationBell.tsx` — add optional `theme?: 'default' | 'neo'` (defaults to `'default'` so Resident/Guard stay untouched in Phase 1)
- Modify: `frontend/src/components/LoginView.tsx` — bold heading with highlighted word + retro window sign-in form
- Modify: `frontend/src/components/AdminView.tsx` — bold header, single responsive top/bottom `<nav>`, retro summary window with inline totals strip + compact breakdown table + open issues table, bold full-width complaint queue rows (not card grid), press-down buttons

### Phase 2 (Wait for User Approval First)
- Modify: `frontend/src/components/ResidentView.tsx`
- Modify: `frontend/src/components/GuardView.tsx`
- Modify: `frontend/src/components/VisitorRequestsPanel.tsx`
- Modify: `frontend/src/components/AnnouncementsPanel.tsx`
- Modify: `frontend/src/App.tsx` (loading, error, and `Access limited` states)
- Remove `'default'` branch from `NotificationBell.tsx` once all roles use `'neo'`
- Run full `webapp-testing` across all roles on real MySQL 8 (`localhost:8082`) and update docs/screenshots as needed.

---

### Task 1 (Phase 1): Design Tokens, `NeoWindow` & `NotificationBell` `neo` Theme
- [ ] Add flat neobrutalist tokens and button/input/highlight utilities in `frontend/src/index.css`.
- [ ] Create `frontend/src/components/NeoWindow.tsx`.
- [ ] Add optional `theme="neo"` prop to `NotificationBell.tsx` without changing Resident/Guard default rendering.

### Task 2 (Phase 1): Restyle `LoginView` and `AdminView`
- [ ] Restyle `LoginView.tsx` with heavy heading + yellow highlighted word + turquoise-bar retro window frame + press-down CTA.
- [ ] Restyle `AdminView.tsx` with:
  - Crisp neobrutalist header (`Admin desk`, `NotificationBell theme="neo"`, tactile `Sign out`).
  - Single responsive `<nav>`: fixed bottom bar on `< 640px`, top tab strip on `sm+`.
  - Retro `summary` window (flat inline headline counts + period toggle buttons + compact breakdown tables + open issues bold list).
  - Retro `filters` strip and bold `complaints-queue` window displaying complaints as full-width table-like rows separated by thick `border-b-[3px] border-black` dividers.
  - High-contrast black-on-bright urgency/status tags (`HIGH` coral, `MEDIUM` yellow, `LOW` neutral; `OPEN` yellow, `IN_PROGRESS` turquoise, `RESOLVED` purple, `CLOSED` neutral).

### Task 3 (Phase 1): Build Check & Desktop / 360px Screenshots
- [ ] Run `npm --prefix frontend run typecheck`, `npm --prefix frontend test`, and `npm --prefix frontend run build`.
- [ ] Start backend (`8082`) + frontend (`5173`) and capture desktop (`1280x800`) and mobile (`360x740`) screenshots of Login and Admin Dashboard (including bell popover and mobile bottom nav), verifying zero console errors and zero horizontal overflow.
- [ ] Inspect screenshots, stop temporary servers, and wait for user approval before Phase 2.
