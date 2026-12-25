# CommunityHub rules

- **Product:** apartment community management platform.
- **Roles:** `ADMIN`, `RESIDENT`, `GUARD`, `STAFF`, `COMMITTEE`.
- **Stack:** React + Vite + TypeScript + Tailwind; Java 21 + Spring Boot (modular monolith, package by feature); MySQL 8 with Flyway; Python FastAPI + scikit-learn in `ml/`.
- **Layout:** `frontend/` `backend/` `ml/` `docs/`

## Working rules

- Propose a plan and wait for approval before writing code.
- Do only what the current task asks. List other ideas, don't build them.
- Controllers stay thin; logic in services; return DTOs, never entities.
- Check role AND ownership on every endpoint: a resident sees only their own flat's data.
- Validate all input. Use one error response format.
- No secrets or real resident data in Git. Use `.env` and keep `.env.example` current.
- Schema changes only through new Flyway migrations.
- Write tests with each feature and run them before saying it is done.
- Never invent results or metrics. If something was not run, say so.
- Explain new concepts briefly so the team can defend the code in review.

## Git rules

- Before each task, pull `main` and create a branch: `week<N>/<task>`.
- After tests pass, show me the files changed and wait for my approval.
- Then commit, push the branch to `origin` and give me the pull request link.
- Never force-push, rewrite history or push directly to `main`.
- Check for secrets and resident data before every commit.
- If a push fails, show the real error. Do not say it was pushed.
