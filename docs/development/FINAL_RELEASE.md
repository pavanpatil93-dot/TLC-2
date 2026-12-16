# TLC commercial release · 16 December 2026

**Hold production.** Candidate #128 from 26516f5 (10 GitHub workflows passed). Main 7130b68. Production cb2d790. Recheck any moving head. No live mutations or credentials in tests.

## Consolidated checklist

| Area | Integrated evidence | Remaining acceptance |
|---|---|---|
|01 Frontend P0|Shell, forms, mobile browser fixtures #125. Include its newer lock tests.|Real navigation, contacts, site visit, tablet and desktop on final build|
|02 Auth P0|Registration, logout and session safeguards from #112|Provider callback, persistent login, switching and full role tests with disposable accounts|
|03 Inventory P0|#124 publication guards and database fixtures|303 public IDs matched 784 sheet IDs. 127 pending and 38 additional verified records lack sheet confirmation. Reconcile authoritative changes before release. 56 missing positive built-up areas.|
|04 Projects P0|GIA regression, directory read isolation. #101/102/104 overlap. Avoid duplicate patches.|413 commercial projects, 68 GIA listings on live API. Verify canonical page, prices and photos. Verify read-only GET on both sources.|
|05 Search P0|Search and selection tests #115|Search to detail, comparison, shortlist and logout on combined build|
|06 Operations P0|#116 submission policies, fixture dashboard|Authenticated approval, edit, audit and public visibility. Master approval writes disabled.|
|07 Broker P1|#103 matcher|Hold detached proposals and verify permissions|
|08 Owner P1|#126 policy and review tests|Keep claims disabled pending authority and durable receipts|
|09 CRM P0|#108 enquiry privacy, #125 concurrency|Submit synthetic enquiry, verify visibility, lead attribution, contact and status edits|
|10 Developer P1|#109 merged, #95 stacked|Verify developer isolation, keep new lead flows inactive|
|11 SEO P1|#122 canonical and robots headers present. Live robots and sitemap returned 200.|Verify indexed public URLs and private exclusions. Hold AI intake.|
|12 PWA P1|#123 successor assets and service worker, Android build|Verify install and offline privacy on devices. Live worker and manifest return HTML.|
|13 Shorts P2|#120 merged foundation|Keep #127 detached pending account and media consent acceptance|

## Follow-up findings

8e30746 passed 10 GitHub workflows. Vercel preview homepage, manifest and worker 200, anonymous session, enquiries and admin users 401 private no-store. Preview inventory 503, database connection failed and Auth and Sheet credentials missing. Live desktop GIA search and detail loaded. Combined resale tower/unit data appeared on the detail page. Suppress legacy tower labels, restrict floors and use exact sheet headers. Retest final version before promotion. Run all HTTP fixtures with Node 24 or Node 22.13+ with type stripping.

## Release control

- [x] Review 53 open and 72 merged PR search results, branch inventory and #128 integration notes. File overlap is insufficient to close work. Preserve earlier stacks and separate Android work.
- [x] Incorporate #129 HTTP checks. Run `node --experimental-strip-types --test tests/release-http-gate.test.mjs` on Node 22.13+ or 24.
- [ ] Confirm final GitHub checks and exact staging deployment. Run HTTP gate on a clean approved origin. Independently compare verification by property code with the authorised sheet. A database fallback does not establish fresh sync.
- [ ] Confirm plan permits commercial hosting, deployment allowance, database, Auth and Sheet connectivity. Test role matrix and journeys above. Use disposable fixtures only.
- [ ] Rehearse rollback on staging. Before promotion record current production alias and deployment, verify previous artifact and data compatibility. Current baseline dpl_FbAK5RhafAmKjLZ8d6hPzcNFHhHh. If a critical regression occurs restore the recorded previous deployment via Vercel rollback, verify domain, anonymous access denial, catalogue and login again. No schema changes.
- [ ] Only after P0 acceptance merge verified SHA, confirm resulting build and aliases, repeat checks on mobile and desktop.

## Authoritative inventory and preview recovery

Read-only join of 784 unique sheet codes and 307 stored commercial records. 180 approved and verified in PostgreSQL, of which 38 lack sheet confirmation. 142 satisfy both status checks before other visibility rules. Public paths require a fresh confirmation set from the authorized sheet, refreshed after two minutes. No data changes. Review sheet outages, new listings and disputed units before release. Preview may use existing pinned public Auth aliases. Test actual connectivity separately from the local provider and role fixtures. Run node --test tests/release-http-gate.test.mjs on Node 24. Keep production frozen pending final evidence.

d3ded23: 22/22 GIA and release HTTP cases passed, including synthetic login, refresh, logout, staff editor restrictions and audit, enquiry and site visit. Three legacy inventory tests lacked a confirmation adapter. Inject fixture codes, retain assertions and add outage and read-only adapter tests. Rollback baseline confirmed on both aliases, direct deployment home 200, DB read passed, anonymous session, enquiries and users 401 private no-store. Vercel rejected rollback eligibility listing (403) and rate-limited preview. No alias change or live rollback. Need authorization for any change to preview credentials.
