# TLC Development Control Ledger (DEV06)

Owner: DEV06 — integration, QA and release controller (`TLC-DEV06-AUTO`).
Branch: `dev06/control-ledger` (long-lived; never merged without founder approval, never force-pushed).
Authority: [Master Blueprint V1.0](../TLC_MASTER_BLUEPRINT_V1.md). This ledger records operational state only; it does not approve releases.

> **Update 23 Dec 2026 (TLC-ULTRA-AUTO-MASTER-P004):** The operating rules for all six automations are in [AUTOMATION_PROTOCOL.md](AUTOMATION_PROTOCOL.md). Execution locking now uses per-scope refs `refs/tlc-locks/<scope>` via [tools/tlc-lock.sh](tools/tlc-lock.sh) (atomic non-force push compare-and-swap, owner, expiry, stale recovery, open-PR conflict detection). The `cycle` object in `TLC_CONTROL_LOCK.json` below is retained for history only. The shared backlog is GitHub Issues labelled `tlc-backlog` (segments #235–#255, tasks #256+). Integration ownership moved from DEV5 to DEV06; DEV05 now owns Shorts/Reels/Flex/Managed Offices/commercial services.

| File | Purpose |
|---|---|
| [TLC_CONTROL_LOCK.json](TLC_CONTROL_LOCK.json) | Controller cycle lock and per-task / per-file leases (machine-readable) |
| [TLC_DEVELOPMENT_BACKLOG.md](TLC_DEVELOPMENT_BACKLOG.md) | Prioritized backlog, agent ownership, protected branches, file reservations |
| [TLC_DEVELOPMENT_STATUS.md](TLC_DEVELOPMENT_STATUS.md) | Shared status report: PRs, CI, deployment, percentages, blockers |
| [TLC_DEV06_EXECUTION_LOG.md](TLC_DEV06_EXECUTION_LOG.md) | Append-only record of every DEV06 cycle (resume point) |

## Cycle lock protocol (duplicate-execution prevention)

The lock lives on the remote branch `origin/dev06/control-ledger`, so `git push` acts as an atomic compare-and-swap.

1. `git fetch origin dev06/control-ledger` and read `TLC_CONTROL_LOCK.json` from the fetched head.
2. If `cycle.status == "running"` and `cycle.expires_at` is in the future → **SKIP** this run (another cycle is active). Report `SKIPPED-LOCKED` and stop.
3. If `cycle.status == "running"` but expired → treat as stale; record `stale_lock_recovered` in the log and continue.
4. Acquire: set `status=running`, `run_id`, `started_at`, `expires_at = started_at + 50 min`, commit `chore(dev06): acquire cycle lock <run_id>` and push **without force**. A rejected (non-fast-forward) push means another run won the race → **SKIP**.
5. Release at the end of the cycle: set `status=idle`, `last_completed_run_id`, `last_fingerprint`; commit with the status/log updates and push (no force).

## No-actionable-work skip

`fingerprint = main SHA + sorted(open PR number:head SHA) + sorted(failing check names on P0 PRs)`.
If the fingerprint equals `last_fingerprint` and no backlog item is `ready-for-gate`, the run reports `SKIPPED-NO-CHANGE` in its conversation only (no commit, to avoid hourly noise) and stops.

## Task and file leases

* Each backlog task has one owner and an explicit file set. A DEV agent must not edit a file leased to another active task.
* Leases are recorded in `TLC_CONTROL_LOCK.json → leases`. Expired leases (`expires_at` passed with no new commits on the branch) are reported, not silently reassigned.
* `protected_branches` may never be pushed to, rebased, merged or conflict-resolved by DEV06 or DEV1–5 until the owner marks them ready.

## Hard rules

No force pushes, no direct pushes to `main`, no destructive database operations, no paid services, no staff-permission expansion without founder approval. Merge only after every mandatory gate passes on the exact PR head. Stop and record when a founder decision is required.
