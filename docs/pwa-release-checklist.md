# TLC PWA release gates

- [x] Manifest, standalone display, application identity and branded icons in source.
- [x] Narrow static-asset cache in source: anonymous, public immutable fingerprinted entry JS/CSS only. No HTML, API, media or CRM interception. No forced activation.
- [ ] Confirm PWA regression tests, TypeScript and Vite production build for this exact commit.
- [ ] Verify deployed manifest, service worker and icon response status and MIME types.
- [ ] Test Android Chrome install, iOS Safari Add to Home Screen, standalone deep links, back navigation, updates and logout/session behaviour.
- [x] Add contextual installation button and iOS guidance without changing approved navigation (source implemented; browser/device verification pending).
- [ ] Coordinate with persistent-login PR #30; test explicit logout, session refresh, role gates and private contacts.
- [ ] Approve visual changes before implementing them.
- [ ] Media, native share, web push, limited public-only offline cache and performance audit.

No inventory, authentication configuration, authorization, storage, credentials or database changes are part of this foundation. The service worker caches only eligible immutable public entry assets; it does not provide offline inventory or HTML navigation. The build now runs the PWA regression suite before TypeScript/Vite. Do not merge until preview and device verification have been recorded.
