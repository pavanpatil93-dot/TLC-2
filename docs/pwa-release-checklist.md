# TLC PWA release gates

- [x] Manifest, standalone display, application identity and branded icons in source.
- [x] Narrow static-asset cache in source: anonymous, public immutable fingerprinted entry JS/CSS only. No HTML, API, media or CRM interception. No forced activation.
- [ ] Confirm PWA regression tests, TypeScript and Vite production build for this exact commit.
- [ ] Verify deployed manifest, service worker and icon response status and MIME types.
- [ ] Verify immutable header on exact fingerprinted entry assets; confirm HTML/API/media are not made immutable.
- [ ] Test Android Chrome install, iOS Safari Add to Home Screen, standalone deep links, back navigation, updates and logout/session behaviour.
- [x] Add contextual installation button and iOS guidance without changing approved navigation (manual fallback visible when native prompt unavailable; simulated install lifecycle tests added; physical device verification pending).
- [ ] Coordinate with persistent-login PR #30; test explicit logout, session refresh, role gates and private contacts.
- [ ] Approve visual changes before implementing them.
- [ ] Media, native share, web push, limited public-only offline cache and performance audit.

No inventory, authentication configuration, authorization, storage, credentials or database changes are part of this foundation. The service worker caches only eligible immutable public entry assets; it does not provide offline inventory or HTML navigation. The build now runs the PWA regression suite before TypeScript/Vite. Do not merge until preview and device verification have been recorded.

Prior preview evidence: b80bc66 had 5 passing regression tests and READY build; its JS response lacked immutable, so the worker safely did not persist it. This revision adds a narrow Vercel header rule and install lifecycle tests; repeat preview checks on the new commit.

Preview evidence for 08f67ca: 9/9 regression tests passed, TypeScript/Vite build succeeded, Vercel READY, manifest/worker/icons and entry assets HTTP 200; both entry JS/CSS served public immutable headers. Physical devices and authenticated flows remain unverified.

- [x] Advisory offline notice warns that displayed availability may be stale; does not queue changes or persist any inventory.
- [ ] Validate offline/reconnect notice on a real device and confirm authenticated requests bypass service worker. Automated worker and connectivity regression tests added.
- [ ] Reconcile and validate persistent-login PR #30 separately. Its current branch is behind main; do not duplicate its auth changes in PR #36.
