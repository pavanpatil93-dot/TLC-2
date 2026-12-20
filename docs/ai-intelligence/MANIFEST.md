# TLC-Gemini-Intelligence — File Manifest (v2.0.0)

Package Name: `TLC-Gemini-Intelligence-v2.0.0.zip`
Prepared By: Google AI Studio Engineering Stream
Exclusions Applied: No API keys, credentials, secrets, `.env` files, `node_modules`, build caches, or unrelated website files included.

## Included Files

| Package Path | Category | Purpose |
| :--- | :--- | :--- |
| `server/ai/index.ts` | Server AI Module | Public barrel exports for all AI modules and Express router |
| `server/ai/types.ts` | Server AI Module | TypeScript contracts, asset classes, built-up PSF, cover ranking, confidential errors |
| `server/ai/config.ts` | Server AI Module | Free-tier model allowlist, `GEMINI_MODEL`, timeouts, payload limits |
| `server/ai/security.ts` | Server AI Module | PII/GSTIN/IFSC redaction, confidential raw-doc guard, injection defense, PSF math, rate limiter |
| `server/ai/client.ts` | Server AI Module | `@google/genai >= 2.4.0` Interactions API client (`store: false`), retries, timeouts |
| `server/ai/propertyExtractor.ts` | Server AI Module | Commercial property, EN/HI/MR/Hinglish WhatsApp, and privacy-safe screenshot/PDF extraction |
| `server/ai/brochureExtractor.ts` | Server AI Module | Multi-page EN/HI/MR brochure extraction mapped to `DirectoryProject` with confidential PDF guard |
| `server/ai/photoClassifier.ts` | Server AI Module | Canonical `MediaScope`/`MediaCategory` photo classifier, localization & batch cover recommendations (`Pending Review`) |
| `server/ai/descriptionGenerator.ts` | Server AI Module | Grounded EN/HI/MR/Hinglish descriptions with attribute PII redaction & `priceMode: 'on-request'` privacy |
| `server/ai/leadAndMatcher.ts` | Server AI Module | Multilingual lead extraction & policy-aligned grounded inventory matching (`inventoryPricingPolicy.ts`) |
| `server/ai/routes.ts` | Server AI Module | Standalone Express `/api/ai` router factory including `POST /classify-photos-batch` |
| `tests/ai-intelligence.test.ts` | AI Test Suite | 14 automated mocked, fallback, security, confidential-doc & HTTP router tests |
| `tests/ai-live-verification.ts` | Live Probe Script | Real SDK live connectivity & 10-scenario synthetic verification runner (`10/10` passed) |
| `docs/ai-intelligence/INTEGRATION_GUIDE.md` | Documentation | Architecture overview and end-to-end integration guide |
| `docs/ai-intelligence/ENV_VARS_RENDER.md` | Documentation | Dependency specs (`@google/genai@^2.4.0`) & Render env config |
| `docs/ai-intelligence/TEST_RESULTS.md` | Verification | Complete offline (14/14) & live free-tier Gemini acceptance results (10/10) |
| `docs/ai-intelligence/MANIFEST.md` | Documentation | Package file inventory and exclusion confirmation |
| `docs/ai-intelligence/CHECKSUM.sha256` | Verification | SHA-256 checksums for all 19 packaged source, test, doc, and patch files |
| `docs/ai-intelligence/patches/backend-server-app.patch.md` | Backend Patches | Patches for `package.json` and `server/app.ts` (ChatGPT) |
| `docs/ai-intelligence/patches/frontend-api-and-ui.patch.md` | Frontend Patches | Patches for `src/lib/apiClient.ts` and TLC screens (Antigravity) |
