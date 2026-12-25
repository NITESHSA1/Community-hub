# CommunityHub Git Workflow

This workflow keeps `main` stable, reviewable, and free of secrets or real resident data.

## 1. Branch Strategy

- **`main` is protected:** never push directly to `main`, never force-push, and never rewrite shared history.
- **Short feature branches:** create one small branch per task off the latest `main` using the format:
  ```text
  week<N>/<short-task-name>
  ```
  Examples:
  - `week1/scaffold`
  - `week2/requirements-doc`
  - `week5/complaints-auth-slice`
- Keep branches short-lived (merge within a day or two) so conflicts stay small.

```bash
git checkout main
git pull --ff-only
git checkout -b week<N>/<task>
```

## 2. Commit Message Format

Use Conventional Commits:

```text
<type>(<scope>): <short imperative summary>
```

- **Types:** `feat`, `fix`, `docs`, `test`, `refactor`, `chore`, `ci`
- **Scopes (optional):** `frontend`, `backend`, `ml`, `db`, `docs`, `ci`
- **Rules:** lowercase summary, no trailing period, under 72 characters.

Examples:
- `chore(backend): add Spring Boot health endpoint and Flyway baseline`
- `feat(complaint): restrict resident reads to own flat`
- `test(ml): verify /health contract response`
- `docs: add architecture ER diagram and RBAC matrix`

## 3. Pre-Commit Checks (Required)

Before committing or opening a PR:
1. Run tests and builds for every changed folder (`frontend/`, `backend/`, `ml/`).
2. Inspect `git status` and `git diff --staged`.
3. Confirm **zero** `.env` files, API keys, passwords, JWT secrets, or real resident/visitor data are staged.
4. Keep `.env.example` updated whenever a new environment variable is added.

## 4. Pull Requests & Review

1. Push your branch to `origin`:
   ```bash
   git push -u origin week<N>/<task>
   ```
2. Open a Pull Request into **`main`** containing:
   - What changed and why (link the requirement or issue ID).
   - Exact commands run and test results (never invent results; state if something was not run).
   - Screenshots for UI changes (include mobile 360px view when relevant).
   - Confirmation that no secrets or real resident data were added.
3. **Require at least 1 reviewer approval** (not the PR author) and **green GitHub Actions CI** (all 3 jobs: `backend`, `frontend`, `ml`) before merging.
4. Use **Squash and merge** (preferred) so `main` has one clean commit per PR, then delete the merged feature branch.

## 5. Handling Push Errors & Conflicts

- If `git pull` or `git push` fails, share the real error message and resolve it cleanly (never bypass with `--force`).
- Update your branch cleanly with `git fetch origin && git rebase origin/main` only on your own unshared branch, or `git merge origin/main` if others are collaborating on it.
