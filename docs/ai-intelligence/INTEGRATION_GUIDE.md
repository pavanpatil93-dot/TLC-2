# TLC — Gemini Intelligence Exportable Package & Integration Guide

> **Owner Stream:** Google AI Studio (`server/ai/*`, `tests/ai-intelligence.test.ts`)
> **Production Host:** **Render** (`node` / Express server-side API calls only)
> **Strict Isolation Guarantee:** Zero shared files (`package.json`, `server/app.ts`, `server/config.ts`, `src/*`, `.env.example`, or DB schemas) were modified. Apply the patches below in coordination with **ChatGPT** (Backend/Deploy) and **Antigravity** (Frontend UI/UX).

---

## 1. Delivered Isolated Files

| File | Responsibility |
| :--- | :--- |
| `server/ai/types.ts` | Strict TypeScript contracts, `CommercialAssetClass`, `PsfSummary`, conflicts, missing fields, confidence scores, brochure/photo/lead/matcher types |
| `server/ai/config.ts` | `loadGeminiConfig()`, configurable `GEMINI_MODEL` (default `gemini-3.5-flash-lite`), verified free-tier allowlist (`gemini-3.5-flash-lite`, `gemini-4-hydrogen`), hard block on deprecated/paid models, timeouts & payload limits |
| `server/ai/security.ts` | Prompt-injection detector & delimiter isolator, confidential Owner/Broker/Client PII & GSTIN/IFSC/PAN/Aadhaar redactor, confidential raw-document privacy blocker (`CONFIDENTIAL_DOCUMENT_BLOCKED`), base64 MIME/size validator, built-up PSF math, rate limiter |
| `server/ai/client.ts` | Server-side `@google/genai` Interactions API wrapper (`ai.interactions.create`), `AbortController` timeout, transient retry, structured JSON schema enforcement, deterministic test DI (`clientOverride`) |
| `server/ai/propertyExtractor.ts` | Commercial property extraction (all 8 Pune asset classes), EN/HI/MR/Hinglish WhatsApp single & batch extraction, privacy-safe screenshot/PDF extraction, conflict & duplicate checks, deterministic fallback |
| `server/ai/brochureExtractor.ts` | Multi-page EN/HI/MR project brochure extraction mapped to `DirectoryProject` / `server/projectDraft.ts`, page citations, MahaRERA & floor conflict holds, confidential PDF guard, duplicate checks, 12-page limit |
| `server/ai/photoClassifier.ts` | Multimodal image classification mapped to canonical `MediaCategory` & `MediaScope` (`PROJECT`/`TOWER`/`UNIT`), caption localization (`en`/`hi`/`mr`), cover score & batch cover recommendation (`classifyAndRecommendPropertyPhotoBatch`), forced `Pending Review` lock |
| `server/ai/descriptionGenerator.ts` | Grounded commercial copy (`headline`, `summary`, `highlights`, `whatsappMessage`, `seoMetaDescription`) in EN/HI/MR/Hinglish using built-up PSF, attribute PII scrubbing, and strict `priceMode: 'on-request'` suppression |
| `server/ai/leadAndMatcher.ts` | Multilingual EN/HI/MR/Hinglish client requirement extraction + grounded commercial inventory matching (`server/inventoryPricingPolicy.ts` alignment, Pre-Leased isolation, localized explanation summaries, zero hallucinated IDs) |
| `server/ai/routes.ts` | Standalone Express router factory `createAiRouter(...)` exposing `/api/ai/*` endpoints |
| `server/ai/index.ts` | Clean barrel export |
| `tests/ai-intelligence.test.ts` | 14 mocked, security, confidential-doc, multilingual & HTTP router contract tests |
| `tests/ai-live-verification.ts` | Live connectivity probe & 10 synthetic acceptance scenario runner (`10/10` passed) |

---

## 2. Dependency & Render Environment Setup (For ChatGPT)

### A. Install Official Gemini SDK
Add to `package.json` `"dependencies"`:
```json
"@google/genai": "^2.4.0"
```
Run `npm install` cleanly before building on Render (verified resolved version: `2.32.0`).
*(Note: `server/ai/client.ts` loads `@google/genai` dynamically at runtime so `tsc --noEmit` stays green even before installation; once `@google/genai >= 2.4.0` is installed, live `ai.interactions.create` calls activate automatically whenever `GEMINI_API_KEY` is configured.)*

### B. Render Environment Variables
Add in **Render Dashboard → Environment** (NEVER commit secrets, NEVER expose via `VITE_*`):

| Variable | Value / Guidance | Required |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | Google AI Studio / Gemini API key (free-tier project) | Yes for live AI (falls back deterministically if absent) |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` (default) or `gemini-4-hydrogen` | Optional (defaults to `gemini-3.5-flash-lite`) |
| `GEMINI_TIMEOUT_MS` | `20000` (clamped `2000`–`45000`) | Optional |
| `GEMINI_RPM_LIMIT` | `12` (protects free-tier RPM cap) | Optional |
| `GEMINI_DAILY_LIMIT` | `200` (protects free-tier daily cap) | Optional |
| `GEMINI_MAX_RETRIES` | `1` (max `2`) | Optional |

> **Free-Tier Privacy Note:** Do NOT disable `redactConfidentialContactsForModel`. On the Gemini free tier, prompts may be reviewed by Google — owner/broker names, mobile numbers, emails, and tax IDs MUST remain scrubbed before leaving Render.

---

## 3. Backend Integration Patch (`server/app.ts`) (For ChatGPT)

Inside `createTlcApiApp(deps: TlcServerDeps)` in `server/app.ts`:

```ts
import { createAiRouter } from './ai/index.js';

// Mount after createAuthMiddlewares(...) inside createTlcApiApp:
app.use(
  '/api/ai',
  createAiRouter({
    // Enforce staff/authenticated user access for AI intake & CRM endpoints
    authMiddleware: (req, res, next) => {
      requireAuth(req, res, () => {
        if (!req.auth || !canSubmitProperty(req.auth.role)) {
          res.status(403).json({ ok: false, code: 'FORBIDDEN', message: 'Staff or approved submitter role required.' });
          return;
        }
        next();
      });
    },
    getRateLimitKey: (req) => req.auth?.userId || req.ip || 'anonymous',
    getExistingInventory: async () => deps.db.getProperties(),
    getExistingProjects: async () => deps.db.getProjects(),
  })
);
```

### Exposed `/api/ai` Endpoints
- `GET /api/ai/status`
- `POST /api/ai/extract-property` `{ text }`
- `POST /api/ai/extract-whatsapp` `{ message }`
- `POST /api/ai/extract-document` `{ kind: 'image' | 'pdf', data, mimeType?, ocrTextHint? }`
- `POST /api/ai/extract-brochure` `{ pagesText?: string[], pdf?: { data, mimeType? } }`
- `POST /api/ai/classify-photo` `{ data, mimeType?, fileName?, contextHint?, targetLanguage?, documentSensitivity? }`
- `POST /api/ai/classify-photos-batch` `{ photos: [...], targetLanguage? }`
- `POST /api/ai/generate-description` `{ ...DescriptionGenerationInput }`
- `POST /api/ai/extract-lead` `{ text }`
- `POST /api/ai/match-requirements` `{ queryText?, leadBrief?, tolerancePercent?, includeNearby?, limit?, targetLanguage? }`

---

## 4. Frontend Integration Snippets (`src/`) (For Antigravity)

### A. `src/lib/apiClient.ts` Helpers
```ts
export const aiApi = {
  status: () => requestJson('/api/ai/status'),
  extractWhatsapp: (message: string) =>
    requestJson('/api/ai/extract-whatsapp', { method: 'POST', body: JSON.stringify({ message }) }),
  extractDocument: (payload: { kind: 'image' | 'pdf'; data: string; mimeType?: string; ocrTextHint?: string }) =>
    requestJson('/api/ai/extract-document', { method: 'POST', body: JSON.stringify(payload) }),
  extractBrochure: (payload: { pagesText?: string[]; pdf?: { data: string; mimeType?: string } }) =>
    requestJson('/api/ai/extract-brochure', { method: 'POST', body: JSON.stringify(payload) }),
  classifyPhoto: (payload: { data: string; mimeType?: string; fileName?: string; contextHint?: string }) =>
    requestJson('/api/ai/classify-photo', { method: 'POST', body: JSON.stringify(payload) }),
  generateDescription: (payload: Record<string, unknown>) =>
    requestJson('/api/ai/generate-description', { method: 'POST', body: JSON.stringify(payload) }),
  extractLead: (text: string) =>
    requestJson('/api/ai/extract-lead', { method: 'POST', body: JSON.stringify({ text }) }),
  matchRequirements: (payload: { queryText: string; tolerancePercent?: number; includeNearby?: boolean }) =>
    requestJson('/api/ai/match-requirements', { method: 'POST', body: JSON.stringify(payload) }),
};
```

### B. Screen Wiring Points
1. **`PropertyUploadScreen.tsx`**:
   - Replace/augment client-only `parsePropertyIntake()` with `aiApi.extractWhatsapp(...)` / `aiApi.extractDocument(...)`.
   - Render `conflicts[]`, `missingFields[]`, `duplicateCandidates[]`, `confidenceLevel`, and `"Pending Human Review"` badge before allowing Save/Submit.
   - Add `"Generate AI Description (EN / HI / MR)"` button calling `aiApi.generateDescription(...)`.
2. **`ProjectDirectoryScreen.tsx`**:
   - Wire PDF brochure upload -> `pdfjs-dist` page text extraction -> `aiApi.extractBrochure({ pagesText })` to populate `DirectoryProject` draft modal with `sourcePagesByField`, RERA validation badge, and `duplicateProjectMatched` warning.
3. **`CentralizedMediaAdminPanel.tsx`**:
   - On photo upload, call `aiApi.classifyPhoto(...)` to pre-select canonical `MediaScope` (`PROJECT` / `TOWER` / `UNIT`) + `MediaCategory` + caption while keeping `approvedForPublic = false` until admin approval.
4. **`CallIntelligenceScreen.tsx` & `ClientMatcherScreen.tsx`**:
   - Wire call/WhatsApp notes -> `aiApi.extractLead(...)` to pre-fill `CrmLead` form.
   - Wire Client Matcher search bar -> `aiApi.matchRequirements({ queryText })` supporting English, Hindi, Marathi, and Hinglish queries with transparent built-up PSF badges.
