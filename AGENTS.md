# CommunityHub rules

- **Product:** apartment community management platform.
- **Developer:** solo developer (keep workflows lightweight and reviewable).
- **Roles:** `ADMIN`, `RESIDENT`, `GUARD`, `STAFF`, `COMMITTEE`.
- **Stack:** React + Vite + TypeScript + Tailwind; Java 21 + Spring Boot (modular monolith, package by feature); MySQL 8 with Flyway; Python FastAPI + scikit-learn in `ml/`.
- **Layout:** `frontend/` `backend/` `ml/` `docs/` `scripts/`

## Runtime & Environment

- The app must run and be verified against **real MySQL 8** (H2 MySQL mode is allowed for fast unit/CI checks only, never as a substitute for real MySQL 8).
- **Backend port:** `8082` (start locally with `scripts/run-backend.ps1`, which loads `.env` without printing its values and overrides any stale `SERVER_PORT` in your shell).
- **Frontend settings:** configure in `frontend/.env.local` (never committed; e.g., `VITE_API_BASE_URL=http://localhost:8082`).

## Working rules

- Project rules in this file override any skill (including commit, branch, plan-location, and approval instructions).
- Propose a plan and wait for approval before writing code.
- Do only what the current task asks. List other ideas, don't build them.
- Controllers stay thin; logic in services; return DTOs, never entities.
- Check role AND ownership on every endpoint: a resident sees only their own flat's data.
- Validate all input. Use one error response format.
- No secrets or real resident data in Git. Use `.env` and keep `.env.example` current.
- Schema changes only through new Flyway migrations.
- Write tests with each feature and run them before saying it is done.
- Never invent results or metrics. If something was not run, say so.
- Explain new concepts briefly so I can defend every line in review.

## Which skill to use when

If a skill references another skill or agent that is not installed, continue without it.

| Situation | Skill |
| :--- | :--- |
| Multi-step task or new feature before writing code | `writing-plans` |
| Any bug, test failure, or unexpected behavior | `systematic-debugging` |
| Before claiming work is done, fixed, passing, or opening a PR | `verification-before-completion` |
| Building or reshaping UI layouts, typography, or styling | `frontend-design` |
| Interactive browser/Playwright checks on the running web app | `webapp-testing` |
| Security-focused review of a diff, commit, or PR | `differential-review` |
| Reviewing API design, defaults, auth/config schemas, or footguns | `sharp-edges` |
| Auditing npm or Python dependencies (Maven/Java is unsupported) | `supply-chain-risk-auditor` |
| Running static security scans with Semgrep (requires `semgrep`, `bash`, `jq`) | `semgrep` |
| Verifying whether a specific security finding is real or a false positive | `fp-check` |

## Git rules

- Before each task, pull `main` and create a branch: `week<N>/<task>`.
- After tests pass, show me the files changed and wait for my approval.
- Then commit, push the branch to `origin` and give me the pull request link.
- Never force-push, rewrite history or push directly to `main`.
- Check for secrets and resident data before every commit.
- If a push fails, show the real error. Do not say it was pushed.
