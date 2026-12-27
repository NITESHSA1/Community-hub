# Workspace Agent Skills — Sources & Provenance

These skills are installed in this workspace only under `.agents/skills/`.
Project rules in `AGENTS.md` always override any instruction inside these skills
(including commit cadence, branch naming, plan storage paths, and report-file creation).

## Installed Skills

| Skill | Source Repository | Pinned Commit | Upstream Path | License | License File |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `frontend-design` | `https://github.com/anthropics/skills` | `719bc4d770751e89b8937629f83a2f87bcdef070` | `skills/frontend-design` | Apache-2.0 | `frontend-design/LICENSE.txt` |
| `webapp-testing` | `https://github.com/anthropics/skills` | `719bc4d770751e89b8937629f83a2f87bcdef070` | `skills/webapp-testing` | Apache-2.0 | `webapp-testing/LICENSE.txt` |
| `writing-plans` | `https://github.com/obra/superpowers` | `522986dabe61efd8bee711a6ffe30df679cf6195` | `skills/writing-plans` | MIT | `writing-plans/LICENSE` (copied from upstream repo root) |
| `systematic-debugging` | `https://github.com/obra/superpowers` | `522986dabe61efd8bee711a6ffe30df679cf6195` | `skills/systematic-debugging` | MIT | `systematic-debugging/LICENSE` (copied from upstream repo root) |
| `verification-before-completion` | `https://github.com/obra/superpowers` | `522986dabe61efd8bee711a6ffe30df679cf6195` | `skills/verification-before-completion` | MIT | `verification-before-completion/LICENSE` (copied from upstream repo root) |
| `differential-review` | `https://github.com/trailofbits/skills` | `c8b882174a4a67ef0ff56ea9eb1f02fd62e764e5` | `plugins/differential-review/skills/differential-review` | CC BY-SA 4.0 | `differential-review/LICENSE` (copied from upstream repo root) |
| `sharp-edges` | `https://github.com/trailofbits/skills` | `c8b882174a4a67ef0ff56ea9eb1f02fd62e764e5` | `plugins/sharp-edges/skills/sharp-edges` | CC BY-SA 4.0 | `sharp-edges/LICENSE` (copied from upstream repo root) |
| `supply-chain-risk-auditor` | `https://github.com/trailofbits/skills` | `c8b882174a4a67ef0ff56ea9eb1f02fd62e764e5` | `plugins/supply-chain-risk-auditor/skills/supply-chain-risk-auditor` | CC BY-SA 4.0 | `supply-chain-risk-auditor/LICENSE` (copied from upstream repo root) |
| `semgrep` | `https://github.com/trailofbits/skills` | `c8b882174a4a67ef0ff56ea9eb1f02fd62e764e5` | `plugins/static-analysis/skills/semgrep` | CC BY-SA 4.0 | `semgrep/LICENSE` (copied from upstream repo root) |
| `fp-check` | `https://github.com/trailofbits/skills` | `c8b882174a4a67ef0ff56ea9eb1f02fd62e764e5` | `plugins/fp-check/skills/fp-check` | CC BY-SA 4.0 | `fp-check/LICENSE` (copied from upstream repo root) |

> **Upstream check (2026-12-27):** Verified with `git ls-remote` against all three upstream `HEAD` commits; the 8 previously pinned skills had zero upstream changes.
>
> **License note:** Trail of Bits skills are licensed under CC BY-SA 4.0 (Attribution-ShareAlike 4.0 International). Adapted versions shared publicly must carry attribution and a compatible license. Third-party rules cloned transiently by `semgrep` (e.g., `trailofbits/semgrep-rules`) may carry their own licenses (such as AGPLv3) and are not vendored here.

## Runtime Needs & Notes

No bundled scripts were executed and no packages were installed when adding these skills.

- `frontend-design`: No external dependencies.
- `webapp-testing`: Requires Python 3 + `playwright` (with Chromium). `scripts/with_server.py` runs user-supplied server commands with `subprocess.Popen(..., shell=True)`. Example scripts contain Linux paths (`/mnt/user-data/outputs/`, `/tmp/`).
- `writing-plans`: No external dependencies. Default plan path (`docs/superpowers/plans/`) and per-task `git commit` steps are overridden by `AGENTS.md` (ask approval before committing).
- `systematic-debugging`: `find-polluter.sh` requires `bash`, Unix `find`/`wc`/`ls`, and `npm`.
- `verification-before-completion`: No external dependencies; relies on existing project test/build commands.
- `differential-review`: Requires `git`; optional `gh` CLI for PR metadata. Avoid running `git checkout <baseline>` on a dirty working tree (use `git show` instead).
- `sharp-edges`: No external dependencies.
- `supply-chain-risk-auditor`: Python >= 3.11 (stdlib only; `uv` optional). Audits npm, PyPI, and Go only (Maven/Java `backend/pom.xml` is unsupported). Sends package names/versions and repository slugs to public APIs (`api.osv.dev`, `registry.npmjs.org`, `api.npmjs.org`, `pypi.org`, `proxy.golang.org`, `api.deps.dev`, `api.github.com`, `api.scorecard.dev`) unless `--offline` is used. Optional: `gh` CLI (raises GitHub API limit from 60 to 5,000 req/hr), `pip-audit`, `osv-scanner`, `cargo-audit`, `bundler-audit`.
- `semgrep`: Requires `semgrep`, `bash`, and `jq` (all currently missing on this machine). `scripts/run-scans.sh` runs `git clone --depth 1` on approved `third_party` HTTPS URLs, prunes non-rule and `mode: join` YAML files from those clones, enforces `--metrics=off`, writes under `$OUTPUT_DIR` (recommend an external path rather than `./static_analysis_semgrep_1`), and deletes cloned repos in Step 5. `scripts/merge_sarif.py` uses Python stdlib only.
- `fp-check`: No external dependencies. Pure markdown instructions.

## Referenced Skills & Agents Not Installed

- `writing-plans`: `superpowers:using-git-worktrees`, `superpowers:subagent-driven-development`, `superpowers:executing-plans`
- `systematic-debugging`: `superpowers:test-driven-development`
- `differential-review`: `differential-review:adversarial-modeler` agent, `audit-context-building`, `issue-writer`, `domain-specific-audits/*`, `not-so-smart-contracts`, `token-integration-analyzer`, `building-secure-contracts/development-guidelines`
- `sharp-edges`: `sharp-edges-analyzer` agent
- `supply-chain-risk-auditor`: `report-writing:writing-style`
- `semgrep`: `/static-analysis:semgrep-scan` workflow, `semgrep-rule-creator`, `semgrep-rule-variant-creator`, `codeql`
- `fp-check`: `data-flow-analyzer`, `exploitability-verifier`, `poc-builder` agents (run those phases inline when needed)
