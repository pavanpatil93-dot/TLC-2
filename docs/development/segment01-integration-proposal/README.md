# Segment 01 Cycle 08 — exact-source runtime integration proposal

Status: **review only; clearance requested, not granted.** Do not apply automatically. DEV1 owns the reconciled candidate and release. The 37 regression tests passed at PR111 8205e40; they exercise the existing helpers and fixtures, not these actual consumers.

Choose exactly one variant for each component, only after shared-path clearance and reconciliation. The two variants for each file are alternatives, never stacked.

| Patch | Exact source commit | Git source blob | Compatible observed variant |
|---|---|---|---|
| app-shell-dev1.patch | fdacec8ffcf457fd411781e346b99ceea94f2b5d | b832b4371932e6301bd5a68bb9bb055ba2453022 | #105 / #121 |
| app-shell-pwa.patch | dc2aad171a621382a94f720d46a02d89d0456c4e | cec09823a5f207f7ecd6e41b4e773f9022c1fe85 | #100 / #123 |
| enquiry-dev1.patch | fdacec8ffcf457fd411781e346b99ceea94f2b5d | 452d06f5939789346f3fcdc958ee7da5dc9e5f52 | #105 / #121 / #100 / #123 |
| enquiry-broker.patch | 5d24b88dbe972c854b93a169850bb7d8ecf2bd18 | 68dee51f98406cf17a50514913ce5fe67fa6d82b | #103 |

Each patch was generated from the fetched exact source; context hunks were replayed in memory to reproduce the proposed content, and preservation checks were performed. This is NOT a git apply check, compiler run, real component mount, or production deployment of these proposed consumers. No new fixture was added.

After clearance, confirm the reconciled source hash matches or explicitly rebase/review the patch. Example from the intended candidate worktree: git hash-object src/components/AppShell.tsx; git apply --check /path/to/chosen.patch. Apply the selected variant only after the existing modalLifecycle and formAccessibility utilities are integrated. Do not blindly merge overlapping branch history.

Drawer: native dialog, initial close-button focus, Escape and guarded backdrop closure, synchronous close before sidebar authentication/sign-out actions, overflow-style cleanup, account/role/status/route/portal transition closure, desktop breakpoint closure for non-public navigation only; public desktop menu remains available. Preserve PWA InstallAppButton and OfflineNotice on PWA variant. Verify actual Tailwind styling, route focus, other overlays, scroll/viewport/safe-area behavior, Safari and physical devices. Native dialog changes top-layer stacking; specifically verify auth modal handoff and PWA install prompt.

Enquiry rail: six unique label/control associations, pressed mode state, confirmation status, busy state, minimum target height and darker WhatsApp background. Existing submit handler, consent, referral attribution, partner controls and native required validation preserved verbatim. Account-switch contact-prefill and in-flight result behavior remain existing risks: existing prev-or-profile effects can retain old fields. Do not infer server attribution/security from synthetic tests. Coordinate actual session-generation/reset and protected API validation with DEV1/02/07 before release.

Acceptance: compile and build exact integrated head, run all 37 prior regressions plus real mounted AppShell and StickyEnquiryBookingRail tests (authenticated and anonymous synthetic accounts, role and route transitions, consent, error announcement, focus restoration, PWA coexistence, no duplicate submission, attribution and stale response protection). No real enquiries or data changes in this proposal.
