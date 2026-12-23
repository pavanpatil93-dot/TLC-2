# TLC Autonomous Development Protocol (TLC-ULTRA-AUTO-MASTER-P004)

Applies to the six scheduled automations: DEV01-AUTO … DEV06-AUTO. Each scheduled run is a fresh remote cloud conversation with no founder present. **Never wait for founder replies.** If something needs a founder decision, record it (issue #269 or a `status:blocked-founder` task) and move on to independent work.

## 1. Ownership (founder-approved 23 Dec 2026)

| Agent | Tier | IST schedule | Scope | Segments (issues) |
|---|---|---|---|---|
| DEV01-AUTO | pro | 09:00, 13:00, 17:00 | Database, Supabase, inventory, commercial projects, Super Admin | 02, 04, 05, 07, 17 |
| DEV02-AUTO | flash | 09:10, 13:10, 17:10 | Website, UI/UX, search, property pages, mobile, PWA | 03, 12, 21 |
| DEV03-AUTO | pro | 09:20, 13:20, 17:20 | Auth, login, Developer/Owner portals, Broker, CRM, WhatsApp, transactions | 01, 06, 08, 09, 14, 15, 16 |
| DEV04-AUTO | flash | 09:30, 13:30, 17:30 | AI advisor, marketing, SEO, calculators, market intelligence | 18, 19, 20 |
| DEV05-AUTO | flash | 09:40, 13:40, 17:40 | Shorts, Reels, Flex Coworking, Managed Offices, commercial services | 10, 11, 13 |
| DEV06-AUTO | pro | 11:30, 15:30, 19:30 | Integration, CI, security, regression, conflicts, release prep, daily founder report | 22 (CI/CD) + cross-cutting |

Segment epics: issues #235–#255 (`tlc-segment`). Tasks: `tlc-task` issues (first batch #256–#269). The old DEV5 "cross-team integration" role in `TLC_DEVELOPMENT_BACKLOG.md` is superseded: integration now belongs to DEV06.

## 2. Shared backlog (GitHub Issues)

* Labels: `owner:devNN`, `priority:P0|P1`, `status:ready|in-progress|blocked|blocked-founder|review|done`.
* **Select next task:** `gh issue list -R pavanpatil93-dot/TLC-2 --label tlc-task --label owner:devNN --label status:ready --state open --json number,title,labels,body` → P0 before P1, lowest number first; skip a task whose "Depends on" issues are still open (unless the dependency is only `status:review` and your work does not touch its files).
* Agents may create new `tlc-task` issues **only inside their own scope** (owner label = themselves) and only for concrete defects found while working. DEV06 may create tasks for any owner.
* After each run, comment on the task: `RUN <run_id>: <result, PR, tests>` and set the status label.

## 3. Atomic execution lock (mandatory)

Tool: `docs/development/control/tools/tlc-lock.sh` (on branch `dev06/control-ledger`). Locks are refs `refs/tlc-locks/<scope>` updated only by non-force `git push` compare-and-swap; the server rejects stale writers. Records hold owner, run_id, task, acquired/expiry; expired locks are recovered with `recovered_from` recorded.

```
git fetch -q origin dev06/control-ledger
git show origin/dev06/control-ledger:docs/development/control/tools/tlc-lock.sh > /tmp/tlc-lock.sh && chmod +x /tmp/tlc-lock.sh
RUN_ID="DEVNN-$(date -u +%Y%m%dT%H%MZ)"
/tmp/tlc-lock.sh acquire agent-devNN DEVNN-AUTO "$RUN_ID" 80        # exit 2/3 → SKIP run (previous cycle active)
/tmp/tlc-lock.sh acquire task-<issue> DEVNN-AUTO "$RUN_ID" 80 <issue> # exit 2/3 → pick next task
/tmp/tlc-lock.sh conflicts <branch> <files you intend to change>      # exit 5 → narrow scope or skip task
... work ...  (renew with `renew` if work exceeds ~60 min)
/tmp/tlc-lock.sh release task-<issue> DEVNN-AUTO "$RUN_ID" "<result>"
/tmp/tlc-lock.sh release agent-devNN DEVNN-AUTO "$RUN_ID" "<result>"
```

Always release in a final step even on failure. Exit codes: 0 ok, 2 LOCKED, 3 LOST_RACE, 4 NOT_OWNER, 5 CONFLICT.

## 4. Workspace

Fresh VM each run. If `/home/antigravity/pavanpatil93-dot/TLC-2` is missing: `gh repo clone pavanpatil93-dot/TLC-2 /home/antigravity/pavanpatil93-dot/TLC-2`. Use an isolated worktree per task: `git worktree add ../wt-<task> -b <branch> origin/main` (or the existing PR branch). Branch names: `devNN/<task-slug>-<yyyymmdd>`. Recover an existing branch/PR before creating a new one.

## 5. Bounded execution and quota

* One task per run. No repository-wide audits. Run only tests relevant to changed files plus `npm run build` (DEV06 runs gate suites only for PRs it is gating).
* No sub-agents, no recursive agents, no model escalation.
* If quota/rate-limit exhaustion is detected: release locks, comment `QUOTA-STOP`, stop. Do not retry.
* Skip the run (`SKIPPED-NO-WORK`, no commit) if there is no eligible ready task.

## 6. Git and production safety

DEV01–05: commit, push own `devNN/*` branches, open/update PRs to `main`; never merge. DEV06: gate PRs, update `dev06/control-ledger`, prepare release PRs; merge only PRs whose every check is green on the exact head and which fall under the existing approved release policy; anything else → founder approval. **No direct pushes to main, no force pushes, no CI bypass, no production migrations / DDL / destructive operations, no permission or security-setting changes, no paid services.** Production is read-only (GET) for verification. Respect `protected_branches` and `reserved_files` in `TLC_CONTROL_LOCK.json` (TLC-ULTRA-CYCLE-002).

## 7. Progress methodology (one method, all reports)

Single method (aligned with the ledger's TLC-CONNECT-MASTER-V1.1 scoring already used in `TLC_CONTROL_LOCK.json → baseline`): overall % = arithmetic mean of the 21 segment scores (SEG-01…21, equal weight), each scored on the evidence scale 0 not started · 25 designed/partial · 50 implemented on branch · 75 merged to main with green CI · 100 deployed and verified live. Every founder report shows: master founder baseline **58.3 %**, the previous report's %, the current %, and the percentage-point change, with per-segment scores. Handover-claimed percentages are not evidence. Do not introduce any other scale.

## 8. Coexistence with other controllers

A separate DEV06 controller (overnight beta-launch cycles, legacy `cycle` lock in `TLC_CONTROL_LOCK.json`) has operated outside these six automations. DEV06-AUTO must SKIP when `cycle.status == "running"` and `cycle.expires_at` is in the future. Before any gate/merge action, re-fetch and confirm the PR is still open and its head SHA is unchanged. Never undo or re-do work recorded in `TLC_DEV06_EXECUTION_LOG.md`.
