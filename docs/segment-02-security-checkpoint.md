# Segment 02 security checkpoint — 2026-12-15

- Base main: `cb2d790106d38206be7ee5da260cb76a57c1779d`.
- Source PR #84: `b6d0b69efe4a4b29735af2cac15fb3686b994543`; historical build and Android checks passed. PR #30 superseded. PRs #99 and #100 lack #84 auth changes and regression gate at inspected heads.
- Recovered four files only after verifying original base and current main blob identities. Added mocked revoked-session and changed-account-status regression cases.
- Authorized TLC2-Staging is healthy; no DB changes. Supabase advisors: 17 informational RLS-enabled/no-policy findings (review intended server-only access); leaked-password protection disabled (warning; no paid activation).
- Vercel metadata shows different preview and production auth configuration names; actual issuer, database and redirect alignment unverified. No secrets decrypted or modified.
- Release gates: current candidate CI, exact SHA preview, synthetic login/refresh/logout, cross-tab and device persistence, server-authoritative role/ownership and public redaction checks. DEV 1 must coordinate a single auth integration with PRs #99/#100; do not merge both #84 and this recovery candidate independently. No production promotion or migration by Segment 02.
