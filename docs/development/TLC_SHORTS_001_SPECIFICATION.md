# TLC-SHORTS-001 — Approved change to Specification v1.1
Approval: founder's explicit approval in TLC Master Development Control, 15 Dec 2026 IST. Status: approved scope, implementation pending. Primary owner: Segment 11; DEV 1 exclusively owns integration/release, DEV 2 owns shared UI. This addendum does not renumber or replace the unrecovered full v1.1 requirement catalog. No paid services, new automations, production writes or release authorized by this document.

## Existing implementation audit (main cb2d790106d38206be7ee5da260cb76a57c1779d)
- src/types/tlc.ts already declares PropertyItem.videoUrl and PropertyMediaItem/mediaItems; reuse/migrate existing video references after checking provenance. Never introduce a second independent media catalog without evaluating a compatible extension or dedicated association model.
- src/utils/projectMedia.ts contains media approval and property/project/tower gallery resolution; web/src/lib/projectMedia.ts reexports it. Preserve photo semantics and approved image fallback; do not put video URLs into photo arrays.
- src/components/CentralizedMediaAdminPanel.tsx handles existing media records and image compression; reuse the authorized media management surface. src/components/ArchitecturalMediaShowcase.tsx and src/screens/ProjectDetailPage.tsx use photo/media models; no short-feed playback found in inspected excerpts.
- server/app.ts has central-media admin mutations and project reads; reuse authorization, persistence and audit contracts only after full inspection. src/store/useTlcStore.ts manages central media. src/components/AppShell.tsx, VisitorAnalytics.tsx are shared navigation/analytics surfaces; no video-specific matches found in inspected source. This is a targeted audit, not an exhaustive search of every branch, database or legacy Android implementation.
- PRs #99/#105 modify media admin, project screens, shell, analytics and WhatsApp; #92 media admin; #93 property upload; #100 shell/PWA; #110 SEO policy; #114 project mapping; #118 CRM spec. Avoid their shared paths unless DEV 1/2 coordinate. Exact latest heads must be refreshed before edits.

## Functional requirements and acceptance criteria
IDs below are local to this change; all are approved scope, not implemented.

| ID | Requirement | Minimum acceptance evidence |
|---|---|---|
| S01 | Paste YouTube Shorts, Instagram Reels or Facebook Reels URL; recognize provider and canonical content identity | Supported exact host/path forms, normalized ID, reject lookalikes, malformed/unsafe URLs; no arbitrary embed HTML |
| S02 | Resolve playback/availability and original creator/source | Provider-supported playback or safe original-link fallback; unavailable/private/removed/age-restricted cases handled; never imply verified playback from syntax alone |
| S03 | Deduplicate provider + canonical content ID; retain multiple approved relationships | Concurrent submissions cannot create duplicate canonical videos; tracking/share URL variants normalize or are flagged unresolved; no blind merges |
| S04 | Associate canonical property, project, broker and developer IDs | Existence, authorization, commercial eligibility, scope and relationship checks; no name-only associations or private contact exposure |
| S05 | Submission from authorized admin/broker/owner/developer contexts | Authenticated submitter assigned server-side; account-scoped drafts; no self-verification, arbitrary claims or publish escalation |
| S06 | Admin approval workflow and asset provenance | Draft/submitted/review/approved/published/rejected/withdrawn states; permission/rights basis, creator attribution, source URL, reviewed time, audit actor; confirmed persistence before success |
| S07 | Public feed and individual shareable TLC Short link | Only approved, published, permitted commercial videos; inaccessible records never exposed via feed, direct URL, API or metadata; current property availability separately checked |
| S08 | Vertical mobile-first feed | One active player, lazy loading, pause off-screen where supported, no unwanted audio, keyboard navigation, reduced motion, accessible fallback; do not obscure provider controls |
| S09 | Related property/project and broker/developer profile CTAs | Navigate canonical public pages; eligible available properties only; no private account IDs or contact details in public payload; historical tour clearly labelled or withheld |
| S10 | WhatsApp sharing and site-visit requests | TLC canonical URL with safe public metadata; user-initiated communications; CRM records consent and idempotent source attribution without leaking private contacts |
| S11 | Save videos and personalized discovery | Private account-scoped saves, unique account/video pair, deletion/opt-out; deterministic matching using explicit preferences and eligible links; anonymous browsing without forced login |
| S12 | Video conversion analytics | Define TLC impressions, player starts/completions only where measurable, CTA clicks, saved items, attributed enquiries and visits; deduplicate events; unknown is not zero; no external provider view-count inference |
| S13 | AI-assisted captions | Optional grounded draft using verified supplied fields and approved tools; no fabricated price/availability, contact leaks, unapproved external processing or automatic publishing; human review required |
| S14 | Monitoring and withdrawal | Periodic/manual permitted revalidation without new schedules; disable invalid media and broken embeds; audit removals and ensure withdrawn videos vanish from public views |
| S15 | SEO and sharing metadata | Canonical TLC URLs; index only eligible meaningful public pages; no invented VideoObject fields or thumbnails; private/draft routes protected; canonical links and noindex tested |
| S16 | PWA and mobile performance/privacy | No offline caching of third-party media or private data; no preloading all players; test iOS/Android desktop browsers and low bandwidth; fallback usable with blocked third-party content |

## Design contract (proposed implementation, schema not yet approved for live migration)
Canonical video record: internal video ID, provider enum, canonical provider content ID, normalized source URL, submitted title/caption, category, creator attribution, optional authorized poster reference, rights basis, review status, publication status, availability/last-checked status, submitter account, reviewer and timestamps, version. Keep private provenance and moderation details outside public projections. Separate many-to-many association records with typed canonical entity IDs, approved scope and version; verify each linked record independently. Saves unique by authenticated account/video; event IDs and consent-aware attribution separate from canonical records. Prefer reuse of existing data models, central media controls, CRM enquiries and analytics; only DEV 1 decides schema migration after reviewing actual persistence and permissions. Do not migrate existing videoUrl blindly. No production DB changes in planning or synthetic tests.

## Security and platform limits
- Strict HTTPS allowlisted provider hosts; reject userinfo, nonstandard ports, IPs, deceptive suffixes and non-video links. Normalize known safe paths; unresolved short/redirect links remain pending unless validated using bounded provider-only redirects. Server must prevent SSRF, private/link-local targets, open redirects, DNS rebinding and unbounded response sizes; no arbitrary URL fetching or executing user-supplied scripts.
- Generate embed URLs from validated IDs/official provider mechanisms; never render raw user HTML/oEmbed HTML without explicit reviewed sanitization and constrained CSP. Keep secrets server-side; consent-aware click-to-load third-party players. Use provider branding/controls and do not download/rehost media or scrape restricted content. Rights and public embed permission are distinct checks.
- YouTube official player docs: https://developers.google.com/youtube/player_parameters and https://developers.google.com/youtube/iframe_api_reference ; minimum functionality https://developers.google.com/youtube/terms/required-minimum-functionality .
- Meta official references: https://developers.facebook.com/docs/plugins/embedded-video-player/ and https://developers.facebook.com/docs/graph-api/reference/oembed-video . Validate actual public Reel support, permissions, app/API/token requirements and terms at implementation time; official provider-only fallback if no free compliant embed. Do not promise uniform autoplay, full-screen controls or completion events across providers. No paid integrations or billing activation.
- Authorization on every mutation/read; server-derived identity, allowlisted payload, no-store private responses, audit review/publish, negative cross-account tests. Public read gate evaluates video approval, rights, source availability and linked entity eligibility. If no eligible association, do not present an unavailable listing as active. No exact units or private broker/owner/client contacts publicly.

## Phased development backlog
| Phase | Work | Owner / dependency | Release acceptance |
|---|---|---|---|
| P0 | Canonical URL parser, provider identity and duplicate candidate tests; read-only legacy videoUrl inventory contract | 11 + 02/03/04 | Synthetic malicious URLs, variants, unsupported providers and fallback tests; no network/write/shared path changes initially |
| P1 | Data model/repository contract, authorized drafts, entity associations, moderation/audit | 11 + 02/03/04/06/07/08/10; DEV 1 schema/API | Concurrent uniqueness, role matrix, permission/rights evidence, fail-closed publication and rollback tests |
| P2 | Read-only eligible feed and canonical Short route, link fallback | 11 + 01/05/12; DEV 2 UI | Public privacy/eligibility tests, broken embeds, responsive accessible feed, no arbitrary HTML |
| P3 | Property/project/profile placements, WhatsApp and site visit CTA attribution | 03/04/07/08/09/10 + 11 | Canonical eligible links, deduplicated enquiries, no private data |
| P4 | Vertical swipe/player lifecycle and mobile performance | 01/12 + 11 | Physical Android/iOS and browser tests, keyboard/reduced motion, low-bandwidth fallback |
| P5 | Scoped saves and personalized discovery | 11 + 02/05/09 | Two-account isolation, consent/opt-out, ranking explainability |
| P6 | Conversion analytics and admin reports | 11 + 06/09/10 | Event definitions, dedupe, no fabricated external metrics, no unsolicited tracking |
| P7 | AI caption draft/review | 11 + 02/06 | Prompt injection, verified facts, no unauthorized AI service, mandatory review |

P0 should be implemented on a dedicated segment11 Shorts code branch after coordination with #110; this specification branch is documentation-only. Existing P0 production stabilization and GIA mandate remain higher release priorities; independent Shorts work may proceed without overlapping active PRs.

## Segment ownership
01 shared design/navigation; 02 URL and authorization/security review; 03 unit eligibility/source video references; 04 canonical projects and project media; 05 eligible discovery; 06 moderation/publish and audit; 07 broker profile/ownership; 08 owner submissions; 09 CRM lead/visit attribution; 10 developer profile/launch; 11 primary feature contract/feed/analytics/SEO/captions; 12 PWA/mobile performance. DEV 1 and DEV 2 resolve shared paths via PR #117 registry. No new segment or automation.

## Definition of done
Exact-head CI and actual tests for each phase; preview validation and provider failure fallbacks; synthetic role/account/eligibility tests, no credentials or live writes; documented physical device results for mobile, rollback and release gate. Central DEV 1 integrates and deploys only after verifying dependencies and production safety. No feature is implemented or released by this specification commit.
