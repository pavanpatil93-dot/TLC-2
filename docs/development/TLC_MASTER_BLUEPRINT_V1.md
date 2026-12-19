The Leasing Company
Master business requirements & development blueprint
Version 1.0 • 20 December 2026 • Approved requirements baseline Q001–Q040
Commercial real estate only. Pune and PCMC first; Maharashtra and India expansion thereafter. Company-led brand: white, charcoal and orange. English interface; multilingual AI.
Mandate
Build a unified marketplace, advisory, verified inventory and project discovery platform. Preserve existing functional code and production data. All enquiries route through TLC. No paid services during beta; unavailable integrations remain disabled rather than simulated.
Document scope
This is a consolidated implementation baseline, not a verbatim transcript or a live repository audit. Q001–Q025 were directly answered; Q026–Q040 and conflict resolutions were subsequently approved. Detailed field lists remain governed by the original questionnaire selections. Proposed technical structures and sequencing below are implementation decisions, subject to repository validation.
Contents
1. Business model and revenue2. Identity, permissions and experience3. Inventory and project governance4. Discovery and property pages5. Stakeholder workspaces and CRM6. Services, media and AI7. Transactions and finance8. Platform architecture and data contracts9. Feature roadmap and ownership10. Integration, release and acceptance11. Open decisions and execution protocol
1 / Business model and revenue
Stakeholder
Approved commercial model
Buyer / investor
Resale and pre-leased 2%; direct developer sale zero buyer brokerage. Free discovery and visits. Investor sourcing success-based; general buyer dedicated sourcing paid.
Tenant / corporate
Standard lease one month rent; corporate two months. Corporate acquisition 2%; renewal one month. Standard renewal case-by-case. Coworking operator commission.
Owner
Lease one month; resale 2%; renewal 15 days rent. Unlimited free listings; physical verification and additional services paid.
Broker
10 active free listings; additional paid; launch registration free, later configurable. Optional premium. Joint deals 50:50 net; independent platform fee configurable.
Developer
Free registration, projects and stock. Sales commission negotiated; leasing two months rent. Enterprise and marketing services paid.
Coworking
Free registration, centres and inventory; negotiated referral/enterprise commission; paid promotions and advanced services.
Vendor
Free registration; 3 active free services; additional paid. Negotiated commission, optional membership.
Advertiser
Fixed packages and performance campaigns; advance payment; launch promotions free, later paid.
Q012–Q016: Standard CRM free, advanced tools paid. AI pay-per-use, credits and subscriptions; reports pay-per-report; 30-day membership trial; cancellation retains paid-period access. Paid listing validity 90 days; free listing availability follows status. Pricing, discounts, credits, GST, refunds and revenue activation controlled by authorized finance/Super Admin. Paid services 100% advance; brokerage due at agreement execution.
2 / Identity, permissions and experience
Q017–Q020, Q026
External roles: guest, buyer, tenant, owner, broker, developer, coworking operator, investor, corporate, advertiser, vendor, referral partner, sourcing manager and independent consultant. Staff: Super Admin, administration, finance/accounting, sales/leasing, sourcing/verification, relationship management, CRM/support, marketing/content/design, research/data, IT, legal, services, operations, HR and read-only audit. Staff invited only; MFA required. Approved roles switch within one account; organizations have employee subaccounts and scoped permissions.
Google registration; verified mobile OTP login with secure account linking and verified beta alternative. Mandatory name, mobile, email, city and role. Identity verification for brokers, owners, developers and vendors; immediate account activation is not publication approval. Role-specific onboarding, profile completion, company details, consent, account deletion request, session controls, rate limiting and audit. Registration alerts to admin; welcome WhatsApp with consent.
Public experience
Home, Properties, Projects, Flex, Shorts, Services, Intelligence, News, Calculators, AI Advisor, Broker and Developer directories, Investments, Post Requirement and List Property. Group navigation for clarity; sticky compact header; role-based mobile bottom navigation, account menu and drawer. Footer includes company, support, policies, careers, partner, advertising, pricing, blog and app links.
Homepage: commercial imagery, prominent traditional/AI search, lease/buy/pre-leased/coworking shortcuts, inventory and project highlights, localities/map, Flex, Shorts/news, intelligence, calculators, services, corporate and investment solutions, trust evidence, FAQs and contact. Common structure with personalized recommendations. No fabricated statistics or testimonials.
Workspace standard
Role-specific SaaS dashboards; rearrangeable widgets, date comparisons, exports, tasks, activity history, scoped analytics, contextual billing, AI assistant and mobile-first workflows. All approved role modules retained; confidential data restricted even within an organization.
3 / Inventory and project governance
Q021–Q022: property intake
Twelve categories: office, retail, coworking/flexible workspace, industrial, warehouse/logistics, commercial land, hospitality, food/beverage, healthcare/wellness, education/institutional, specialized commercial, commercial buildings/developments. Retain approved subtypes; separate asset type, transaction, furnishing, grade, construction and pre-leased attributes.
AI-assisted quick post target under 30 seconds for prefilled cases; detailed form, tap choices, searchable selectors, single/bulk/batch intake. 80% applicable-field completeness plus mandatory validation; private drafts. Search existing projects; unknown projects create private requests. Verified contributors publish directly; others require approval. Warn potential duplicates, block confirmed duplicates. Listing owner edits with authorization and audit. Dashboard posting alerts.
Field families: identity, project/unit, location, area/dimensions, commercial terms, furnishing/configuration, utilities/amenities, ownership/legal, pre-leased financials, availability, provenance and verification. Built-up PSF; distinguish carpet, built-up and saleable; calculated areas marked estimates. 20 photos, multiple upload/camera/drag-drop, AI tagging and cover confirmation, compression/responsive formats, TLC and authorized partner watermark. Video, YouTube and Reels links; optional floor plans. Preview, share link and marketing card.
Q024: project authority
All verified commercial projects retained even without inventory. Super Admin/developers create; mandatory admin approval. Canonical ID, official name, aliases and location; duplicate merges reviewed with linked properties preserved. Authorized updates, document/physical verification, configurable reverification. Separate construction, stock, verification and publication states. Sold-out developer stock routes to resale, lease and TLC sourcing. Internal contacts only; authorized brochure access; no project comparison.
Project data: identity, developer, location/connectivity, building specifications, amenities, statutory evidence, market benchmarks, contacts, inventory and governance. One authoritative project record supplies inherited building attributes. Archive questionable records rather than delete; preserve provenance and source evidence.
4 / Discovery and property pages
Q023: individual pages
Premium brochure-style page with cover/grid/categorized gallery, video, highlights, area, configuration, terms, amenities, project/developer, location, investment information, market context, similar inventory and services. Guest sees cover, basic specifications and locality; login unlocks public details and exact pricing. Unit number configurable; exact address after approved enquiry. Documents require authorization. Public verified badge; detailed history internal. Dynamic transaction CTA; sticky mobile Call, WhatsApp and Site Visit. Prefilled role-specific enquiry, TLC-confirmed date/time, multiple shortlists, compare three, branded downloads and sharing. All statuses clearly marked; sponsored recommendations labeled.
Q025: search
Traditional, AI and map discovery. Desktop split list/map; mobile single-column cards; grid/list/map choices. Instant category-specific filters, intelligent aliases and multilingual spelling, multiple localities/corridors, relevance and availability ranking, page-number pagination. Guest previews and indicative public price ranges; exact price after login. View/save/enquire; available default with optional unavailable filter. Recent history and personalization; no saved searches. No results: alternatives, requirement submission and sourcing.
Filter families: transaction/category/project/developer, geography/radius/map bounds/connectivity, budget and PSF, commercial terms, area/configuration, amenities, investment/yield/lease, industrial specifications, source and quality. AI accepts text, voice, screenshots and documents in English/Hindi/Marathi/Hinglish; weighted explainable matching with authorized off-market data only. Match alerts tied to client requirements and consent. Approximate map locations until approved enquiry; transport, IT/industrial layers and evidence-based heatmaps. Limited free AI searches, paid usage thereafter.
Security acceptance: protected price/address/unit/documents must not leak through APIs, map coordinates, search filtering side channels, structured data, social previews, downloadable cards or AI outputs. Public SEO previews remain indexable.
5 / Stakeholder workspaces and CRM
Workspace
Core modules (Q026–Q030)
Buyer / tenant
Discovery, requirements, shortlists, visits, offers, agreements, payments; tenant lease costs, renewals, relocation and setup.
Owner
Portfolio, posting, status, analytics, verification, enquiries, visits, offers, tenants, rent, vacancy, renewals, documents and paid services.
Broker
Inventory, posting, credits, client CRM, matching, shortlists, visits, deals, brokerage, partner directory, team, marketing, intelligence and WhatsApp.
Developer
Company, projects, updates, unit stock, pricing, leads, channel partners, visits, bookings, commission, campaigns, analytics and documents.
Investor / corporate
Portfolio, acquisition, returns, rental income, exit, advisory; corporate multi-city sourcing, leases, costs, expansion, teams and billing.
Coworking / vendor
Centres or services, availability, pricing, bookings, enquiries, CRM, delivery, revenue, settlements, campaigns and teams.
Advertiser
Campaign creation, placements, creative, scheduling, targeting, budget, impressions, clicks, conversions and billing.
Referral / sourcing / consultant
Referral codes, leads and settlements; sourcing requirements, owner contacts, verification, matching and visits; consultant CRM, advisory, reports and deals.
Central CRM
Capture website, WhatsApp, call, referral, campaign and offline leads. Manual and AI extraction, duplicate detection/authorized merge, qualification, assignment, first documented meaningful engagement ownership, follow-ups, interaction history, client-specific shortlists and automatic matching. All enquiries enter TLC; partner access is scoped. Standard CRM free; advanced paid. Track lead source, status, owner, next action and conversion.
6 / Services, media and AI
Q031–Q032: Flex and commercial services
Verified coworking operators, centre/seat/cabin/floor inventory, hourly/daily/monthly/enterprise pricing, enquiry and booking, availability, comparison, enterprise sourcing and negotiated referral commission. Vendor catalogue, quotations, orders, delivery, verified customer reviews, complaints, settlement and paid promotions. Service categories include interiors, architecture, construction, legal/tax, facility/property management, IT, security, housekeeping, relocation, signage, media, furniture, HVAC and electrical. Online payment/settlement stays gated pending compliant infrastructure.
Q033: Shorts and news
Vertical feed, authorized contributors, moderation and rights verification, canonical property/project links, likes/saves/shares/comments/reports, personalization, sponsored content and engagement/conversion analytics. News requires dated source. Target 200 approved videos: 60 property, 40 project, 40 coworking, 20 news, 20 infrastructure, 20 education/investment. Target is not existing content; no fabricated media or copyright downloads.
Q034–Q035: intelligence and AI
Building/locality/corridor/city benchmarks, built-up PSF, separate asking and transaction prices, verified occupancy/vacancy, historical trends, heatmaps, paid reports. Free calculators: yield, ROI, IRR, loading, brokerage, GST, stamp duty, escalation, deposit, occupancy cost, lease-versus-buy and cash flow. Advanced analysis paid. AI: multilingual extraction, matching, marketing, role assistants and automation; source-grounded outputs, configurable model, permission checks, limited free credits. Never invent missing data; review drafts before publication.
Q036: communication
Central communication timeline, branded property and shortlist links, requirement extraction, consent-based alerts/welcome/campaigns, visit and payment reminders, configurable templates. Official WhatsApp integration when feasible; manual sharing during zero-cost beta. No claim of automated delivery without provider confirmation.
7 / Transactions, finance and growth
Q037: deal lifecycle
Requirement → shortlist → enquiry → TLC-confirmed visit → feedback → offers/counteroffers → token → LOI/MOU → agreement → brokerage collection → settlement → closure → renewal. Track cancellations and rescheduling. Digital and signed agreements; secure documents; partial payments and audit history. No commission on unsuccessful closure. Joint broker split 50:50 net after approved expenses; external referral 20% of TLC brokerage; multi-broker and employee incentives configurable. Settle within seven working days after full collection and successful closure.
Q038: operations
Super Admin controls users, organizations, inventory, governance, revenue streams, discounts, invoices, refunds, collections, GST/TDS where applicable, commission ledger, expenses, team performance, disputes, exports, audit and feature activation. Separate receivables and payables by stakeholder; aging, statements, profitability, receipts, wallet/credits and promotional rules. Finance authorization for overrides. Payment gateway, wallet and vendor settlement require compliance review before activation.
Q039: growth
Mobile-first website and PWA, Android then iOS. Dynamic role navigation, consent-based push, technical/local/programmatic SEO, location/project/category/transaction landing pages, social content, referrals, loyalty, attribution, campaigns, email and conversion analytics. Native apps and paid acquisition are later phases, not beta blockers.
Commercial success measures
Proposed metrics: qualified enquiries, enquiry-to-visit rate, visit-to-deal rate, collected brokerage, time to publish, verified active inventory, duplicate rate, lead response time, paid service conversion and retention. Baseline before setting numeric targets. Never equate implementation percentages with production acceptance.
8 / Target platform architecture
Proposed logical architecture: public website/PWA and role workspaces → authenticated API boundary → domain services → authoritative PostgreSQL-compatible database and media storage. Existing repository and hosting retained; validate actual deployed configuration before changes. Avoid unnecessary microservices or a second authoritative database.
Domain
Logical entities / contracts
Identity
User, role, organization, membership, permission, verification, consent, session
Inventory
Project, alias, property, classification, availability, media, document, provenance, review
Discovery
Search query, requirement, match, shortlist, comparison, market observation
CRM
Lead, enquiry, assignment, activity, task, visit, offer, deal, agreement
Finance
Price rule, entitlement, invoice, receipt, payment, commission, settlement, audit
Marketplace
Operator, centre, workspace, vendor, service, quote, booking, order, review
Media / AI
Video, rights evidence, moderation, campaign, AI draft, usage credit, source reference
Operations
Feature flag, event/outbox, notification, job, reconciliation, audit event
These are logical entities, not instructions to create duplicate physical tables. DEV1 maps them to existing schemas; DEV5 approves shared contracts. Use stable IDs, referential integrity, scoped access, idempotent writes, versioned migrations, transactional finance, private document storage and signed access. Separate public projections from protected data. Derive inventory counts and financial totals from authoritative records. External integrations use adapters and explicit unavailable states.
Infrastructure baseline
GitHub pavanpatil93-dot/TLC-2, main; Render tlc-pune; existing production PostgreSQL-compatible store; HE5-0 authorized commercial master source for reconciliation. Verify database authority and actual environment before migration. No credentials in repository, logs or deliverables. Preserve existing infrastructure unless a tested migration is approved.
9 / Feature roadmap and ownership
ID / feature
Lead
Phase
01 Core UI/UX and homepage
DEV2
P0
02 Authentication and RBAC
DEV3
P0
03 Property intake and inventory
DEV1
P0
04 Commercial projects
DEV1
P0
05 Search and discovery
DEV2
P0
06 Super Admin / operations
DEV1
P0
07 Broker network
DEV3
P0
08 Owner portal
DEV3
P0
09 Client CRM
DEV3
P1
10 Developer sales / monetization
DEV3
P2
11 Marketing, SEO and AI integration
DEV4
P1–P3
12 Mobile / PWA
DEV2
P0; native P4
13 Shorts and Reels
DEV2
P2
14 Flex coworking
DEV2
P2
15 Market intelligence
DEV4
P3
16 WhatsApp hub
DEV3
P1
17 Deals and transactions
DEV3
P1
18 Commercial calculators
DEV4
P3
19 Map intelligence
DEV2
P0–P3
20 Services marketplace
DEV2
P2
21 AI advisor
DEV4
P1–P3
22 Data quality and reliability
DEV1
P0 onward
DEV5 owns cross-team integration, CI, release acceptance and production deployment. DEV1 owns database/inventory contracts; DEV3 owns identity and finance contracts; DEV2 owns shared UI; DEV4 owns AI/analytics contracts. Cross-domain features require joint contract review. P0 supervised beta; P1 revenue operations; P2 marketplace expansion; P3 intelligence and enterprise; P4 native and geographic expansion. Phases are proposed sequencing, not delivery dates.
10 / Integration, release and acceptance
Execution protocol
DEV5 first records current main SHA, deployed SHA, open PRs, schema, flags, inventory counts and API health. Each DEV branches from the agreed baseline, audits existing functionality against this document, classifies reuse/fix/build/blocked, and implements only verified gaps. No blanket rewrite. Shared files and migrations coordinated through DEV5; no simultaneous production deploys. If push is blocked, export commit bundle/patch with checksum and test evidence for integration.
Mandatory acceptance gates
P0: mobile and desktop homepage/navigation; secure registration/login and role isolation; create/edit property with photos, duplicate and completeness checks; verified project linking and approval; search/filter correctness; protected details; real enquiry persistence; broker/owner dashboards; backup and reconciliation. P1: CRM assignment, matching, shortlist sharing, confirmed visits, offers and ledger persistence; finance arithmetic and concurrent-write tests. P2+: real media playback/rights, booking and payment gates, vendor and developer workflows, source-backed intelligence.
All releases: typecheck, lint, build, relevant unit/integration/regression tests; anonymous and authorized API checks; responsive checks at 360/390/768/1440 widths; no secret exposure; migration rehearsal and rollback plan; compare pre/post inventory and linked records; deploy verified commit; confirm live SHA and actual workflows. No fabricated test evidence. Roll back application or disable feature on failure; database rollback must preserve new writes.
Reporting standard
0% not implemented; 25% partial; 50% implemented and locally tested; 75% integrated; 100% live acceptance verified. Report per feature with evidence, not unsupported overall percentages. Each cycle reports Prompt ID, baseline/head SHA, PR, files, tests, migration impact, deployment SHA, live acceptance, blockers and next action. Use independent sequential IDs TLC-DEV01-P001 through TLC-DEV05-P001; increment only after corresponding report.
11 / Open decisions and next execution
Configuration and launch blockers
Exact paid service prices, independent broker platform fee, corporate versus standard tenant eligibility, investor sourcing eligibility, deductible expenses, AI free quotas, paid listing renewal rules and refund/booking policies remain to be configured. Tax, professional referral, payment and wallet compliance require review. OTP, WhatsApp, AI, storage and maps may exceed free quotas; use verified free alternatives or gate features. Two hundred approved videos require real rights-cleared content. Current repository, schema, deployment and authenticated workflows have not been independently audited in this document.
Approved conflict resolutions
Private project requests with admin publication; verified contributor direct property publication; block confirmed duplicates; scoped employee access; public indicative ranges and login-only exact prices; authorized documents; approximate locations until enquiry approval; no project comparison or saved searches; compare three properties; standard CRM free and advanced paid; public verification badge/internal history; advertising checks; secure beta login alternative; gated compliant payments; separate paid listing expiry; common homepage with personalized recommendations.
Next action: DEV5 baseline audit
Before implementation, produce a traceability matrix for Q001–Q040 and all 22 segments, with requirement ID, existing file/API/schema, current evidence, gap, priority, owner, dependencies and acceptance test. Reconcile latest PRs and deployed commit. Allocate independent work packages to DEV1–4, coordinate contracts and merge only verified changes. Preserve all existing data and functional code. No destructive production operation authorized by this blueprint.
Document status: approved business baseline; technical design and roadmap proposed for implementation validation. No code, database or production changes performed as part of this document.