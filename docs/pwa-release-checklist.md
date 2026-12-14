# TLC PWA release gates

- [x] Manifest, standalone display, application identity and branded icons in source.
- [x] Network-only service worker; no cache interception or API persistence.
- [ ] Confirm TypeScript and Vite production build for this exact commit.
- [ ] Verify deployed manifest, service worker and icon response status and MIME types.
- [ ] Test Android Chrome install, iOS Safari Add to Home Screen, standalone deep links, back navigation, updates and logout/session behaviour.
- [x] Add contextual installation button and iOS guidance without changing approved navigation (source implemented; browser/device verification pending).
- [ ] Coordinate with persistent-login PR #30; test explicit logout, session refresh, role gates and private contacts.
- [ ] Approve visual changes before implementing them.
- [ ] Media, native share, web push, limited public-only offline cache and performance audit.

No inventory, authentication configuration, authorization, storage, credentials or database changes are part of this foundation. The service worker does not provide offline access yet. Do not merge until preview and device verification have been recorded.
