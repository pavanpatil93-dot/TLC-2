# TLC Gemini Intelligence — Live & Automated Verification Results (v2.0.0)

**Verification Timestamp:** 2026-12-18T02:47:56-08:00
**Target Host:** Render (Node 22 + Express)
**Verified SDK:** `@google/genai@^2.4.0` (resolved `2.32.0`) using `ai.interactions.create` (`store: false`)
**Live Free-Tier Default Model:** `gemini-3.5-flash-lite` (`GEMINI_MODEL` also supports `gemini-4-hydrogen`)

---

## 1. Automated Unit, Security & HTTP Contract Suite (`tests/ai-intelligence.test.ts`)

Command: `npm run test:auth && npm run test:projects && npx tsx --test --test-reporter=dot tests/ai-intelligence.test.ts && npx tsc --noEmit`
**Result:** **14/14 AI tests passed**, **28/28 `test:auth` passed**, **18/18 `test:projects` passed**, and **`tsc --noEmit` passed with 0 errors (exit code 0)**.

| # | Test Suite Coverage | Outcome |
| :--- | :--- | :--- |
| 1 | Config free-tier model allowlist, paid/deprecated blocking, key non-exposure | **PASSED** |
| 2 | Confidential Owner/Broker/Client PII, GSTIN, PAN, IFSC & Aadhaar redaction + MahaRERA preservation + prompt-injection neutralization + Built-up PSF + duplicate check | **PASSED** |
| 3 | All 8 commercial asset classes (Office, Shop, Showroom, Warehouse, Industrial, Commercial Land, Hospitality, Pre-Leased) & deterministic fallback | **PASSED** |
| 4 | Multilingual Hindi/Marathi/Hinglish WhatsApp batch intake + Devanagari digits (`१,५००`) + conflicting carpet area hold (`null`) | **PASSED** |
| 5 | Screenshot & PDF MIME/size validation + mocked multimodal flow | **PASSED** |
| 6 | Multi-page project brochure extraction (`DirectoryProject` mapping, 12-page limit, cross-page RERA conflict hold, duplicate match) | **PASSED** |
| 7 | Photo classification canonical `PROJECT`/`TOWER`/`UNIT` scope enforcement & `Pending Review` lock + malformed JSON fallback | **PASSED** |
| 8 | Description generation with Built-up PSF, strict `priceMode: 'on-request'` rupee/Devanagari leakage scrubbing, and Marathi/Hindi outputs | **PASSED** |
| 9 | Lead extraction & requirement matching (`Commercial` + active + `Pre-Leased` boundaries, hallucinated ID rejection, price privacy) | **PASSED** |
| 10 | Express Router contract (`GET /status`, `POST /extract-whatsapp`, `400` validation, `429 Retry-After` sliding-window rate limit) | **PASSED** |
| 11 | Auth middleware `403`/`200` enforcement, HTTP `402 payment_required` classification, timeout abort + fallback | **PASSED** |
| 12 | Confidential raw document safeguard (`CONFIDENTIAL_DOCUMENT_BLOCKED` HTTP `422` on underscored KYC/PAN/legal PDFs with 0 model calls; raw binary withholding when PII detected in OCR) | **PASSED** |
| 13 | Batch photo classification & cover recommendations (`recommendedUnitCoverIndex`, `recommendedProjectCoverIndex`, floor-plan cover exclusion, `Pending Review`, `POST /classify-photos-batch`) | **PASSED** |
| 14 | Multilingual Marathi brochure parsing, Hinglish description with attribute PII scrubbing/`publicFloorOnly`, and Marathi grounded matcher summaries | **PASSED** |

---

## 2. Live Gemini API Connectivity & 10-Scenario Synthetic Acceptance (`tests/ai-live-verification.ts`)

Using free-tier `GEMINI_API_KEY` (`TLC-Gemini-Free`) and `@google/genai@2.32.0`:
- **Minimal Ping Probe:** `HTTP 200 OK` from `gemini-3.5-flash-lite` in `1,006 ms` (`{"status":"connected","city":"Pune"}`).
- **Live Result:** **`10/10` scenarios passed live (`usedFallback: false`, `fallbackUsed: 0/10`)**.

| Scenario | Model Used | Fallback? | Latency | Key Verified Output |
| :--- | :--- | :--- | :--- | :--- |
| 1. English Commercial Intake | `gemini-3.5-flash-lite` | `false` | 1,618 ms | Office · WTC Pune · Kharadi · Built-up PSF `₹75` · 2 PII redacted |
| 2. Hindi & Marathi WhatsApp | `gemini-3.5-flash-lite` | `false` | 12,612 ms | 2 units (`hi` Kharadi Office ₹1.2L, `mr` Baner Shop ₹85k) |
| 3. Mixed-Language Broker | `gemini-3.5-flash-lite` | `false` | 1,607 ms | Hinglish · Panchshil Business Park · Viman Nagar · Built-up PSF `₹80` · 2 PII redacted |
| 4. Screenshot Extraction | `gemini-3.5-flash-lite` | `false` | 10,330 ms | Showroom · Bundgarden · Built-up PSF `₹20,000` · 1 PII redacted (raw image withheld) |
| 5. Multi-Page Brochure | `gemini-3.5-flash-lite` | `false` | 1,202 ms | Amar Business Zone · Amar Builders · Baner · `P52100022222` · Ready to Move |
| 6. Photo Classification | `gemini-3.5-flash-lite` | `false` | 9,640 ms | `UNIT` / `Workstations` · `Pending Review` (`approvedForPublic: false`) |
| 7. AI Lead Extraction | `gemini-3.5-flash-lite` | `false` | 883 ms | Hinglish · Office Lease · `['Kharadi', 'Magarpatta']` · 2500 sqft · ₹2.5L · 2 PII redacted |
| 8. Commercial Description (`mr`) | `gemini-3.5-flash-lite` | `false` | 1,466 ms | Marathi copy · Built-up PSF `₹75` · privacy check passed |
| 9. Grounded Inventory Matching | `gemini-3.5-flash-lite` | `false` | 1,714 ms | Hinglish · `prop-wtc-live` (`100/100`) · Built-up PSF `₹75` · summary grounded |
| 10. Batch Photo Cover Ranking | `gemini-3.5-flash-lite` | `false` | 18,296 ms | 2 photos ranked · `recommendedUnitCoverIndex: 1` (interior over plan) · `Pending Review` |
