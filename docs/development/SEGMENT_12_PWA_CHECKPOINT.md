# Segment 12 — PWA and mobile integration checkpoint

Cycle 01, 15 Dec 2026 IST. Segment scope confirmed by PR117 coordination registry: PWA, installation, caching and mobile integration. The complete approved v1.1 register and exact requirement IDs have not been recovered; this checkpoint is not a substitute.

## Verified baselines
- TLC-2 main cb2d790106d38206be7ee5da260cb76a57c1779d: no native Android Gradle project or PWA worker/manifest in recursive tree. Android workflow green does not establish APK compilation (Gradle and APK steps skipped in inspected run 49558903676).
- Original PR36 closed unmerged at 9d1777019184a1f7c2d4a94b178b9c452edbd3ed; recovery PR100 at dc2aad171a621382a94f720d46a02d89d0456c4e, stacked on PR99. Existing install prompt, iOS manual instructions, icons, manifest, advisory offline notice and 12 simulated regression cases recovered; physical devices unverified.
- TLC-1 native main 74cbfff230bca06a377c06ce2c29f1c3ee5ff99e contains Gradle, PendingSyncQueue, PendingSyncWorker, AppsScriptSyncProtocol and associated tests; latest push build runs 43423531034 and 43423531039 failed. Native/web synchronization not demonstrated. Do not imply APK availability.
- DEV1 #105 fdacec8; auth #112 46b12cf; #117 coordinates #100 with DEV1/#105, Segment02, Segment01, Segment11. Preserve auth, SEO, shell and shared routing reservations.

## Independent implementation
Branch segment12/pwa-cache-safety-20261215 is based exactly on PR100. Changes relative to PR100:
- 3ae08f0: public/sw.js: bypass explicit cache-control modes, range and conditional requests; refuse partial/mismatched response URL; validate cached responses before reuse; version TLC-only cache.
- 0acccd7: tests/pwa-foundation.test.mjs: four new simulated worker cases (16 total). Vercel existing build command runs suite before TypeScript/Vite. Exact-head CI/preview pending at checkpoint creation.

## Coordination handoff
Draft candidate targets main for existing CI triggers, but inherits PR99 and PR100; never merge independently or duplicate inherited changes. DEV1 should integrate ONLY the above isolated worker/test diffs and reconcile auth/SEO/shell separately. No production, credentials, database, PWA scope expansion, native files, or automations changed. No offline HTML/inventory, private caching, push or forced reload.
Next: exact-head test logs, Vercel status (skip quota blocker), manifest/worker MIME and cache headers, authenticated session/device installation and real offline/reconnect testing, then independently validate install lifecycle. Central DEV1 exclusively controls release.
