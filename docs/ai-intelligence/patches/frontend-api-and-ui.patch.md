# Frontend API & UI Integration Patches (For Antigravity / UI/UX)

All Gemini calls run **exclusively server-side** via `/api/ai/*`. The browser never imports `@google/genai` or handles `GEMINI_API_KEY`.

---

## Patch 1: `src/lib/apiClient.ts`

Add typed client helpers using TLC's existing authenticated request wrapper (`requestJson` / `getAuthHeaders`):

```ts
export const aiApi = {
  getStatus: () => requestJson<{ ok: boolean; status: Record<string, unknown> }>('/api/ai/status'),

  extractPropertyText: (text: string) =>
    requestJson('/api/ai/extract-property', {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),

  extractWhatsappBatch: (message: string) =>
    requestJson('/api/ai/extract-whatsapp', {
      method: 'POST',
      body: JSON.stringify({ message }),
    }),

  extractDocument: (payload: {
    kind: 'image' | 'pdf';
    data: string;
    mimeType?: string;
    ocrTextHint?: string;
  }) =>
    requestJson('/api/ai/extract-document', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  extractBrochure: (payload: {
    pagesText?: string[];
    pdf?: { data: string; mimeType?: string };
  }) =>
    requestJson('/api/ai/extract-brochure', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  classifyPhoto: (payload: {
    data: string;
    mimeType?: string;
    fileName?: string;
    contextHint?: string;
    targetLanguage?: 'en' | 'hi' | 'mr';
    documentSensitivity?: 'public_marketing' | 'confidential' | 'restricted';
  }) =>
    requestJson('/api/ai/classify-photo', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  classifyPhotosBatch: (payload: {
    photos: Array<{ data: string; mimeType?: string; fileName?: string; contextHint?: string }>;
    targetLanguage?: 'en' | 'hi' | 'mr';
  }) =>
    requestJson('/api/ai/classify-photos-batch', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  generateDescription: (payload: {
    assetClass?: string | null;
    propertyType?: string | null;
    transactionType: string;
    projectName?: string | null;
    location: string;
    carpetAreaSqFt?: number | null;
    builtUpAreaSqFt?: number | null;
    priceMode?: 'public' | 'on-request';
    priceOrRent?: number | null;
    furnishing?: string | null;
    possession?: string | null;
    targetLanguage?: 'en' | 'hi' | 'mr' | 'hinglish';
    tone?: 'executive' | 'whatsapp' | 'seo';
  }) =>
    requestJson('/api/ai/generate-description', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  extractLead: (text: string) =>
    requestJson('/api/ai/extract-lead', {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),

  matchRequirements: (payload: {
    queryText: string;
    tolerancePercent?: number;
    includeNearby?: boolean;
    limit?: number;
    targetLanguage?: 'en' | 'hi' | 'mr' | 'hinglish';
  }) =>
    requestJson('/api/ai/match-requirements', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
```

---

## Patch 2: Screen-by-Screen UI Wiring

### 1. `src/screens/PropertyUploadScreen.tsx`
- On WhatsApp paste or Screenshot/PDF upload:
  - Call `aiApi.extractWhatsappBatch(pastedText)` (or `aiApi.extractDocument(...)`).
  - Populate form fields **only for non-null values** (`carpetAreaSqFt`, `builtUpAreaSqFt`, `rent`, `priceSale`, `location`, `projectName`, `furnishing`, `possession`, etc.).
  - Display:
    - **Confidence Badge** (`high` / `medium` / `low`) and fallback notice if `usedFallback === true`.
    - **Built-up PSF Preview** (`psf.pricePerSqFtBuiltUp`, `psf.basisUsed`).
    - **Conflicts Alert Panel** (`conflicts[]` — highlight any field held `null` for manual selection).
    - **Missing Fields Checklist** (`missingFields[]`).
    - **Duplicate Candidate Warning** (`duplicateCandidates[]` linking to existing `propertyCode`).
    - **Privacy Badge** (`security.redactedItemsCount` phone/email items scrubbed before AI inspection; broker/owner contact stays local until form submission).
  - Add **"Generate AI Copy (EN / HI / MR)"** button calling `aiApi.generateDescription(...)` to fill remarks/WhatsApp share text cleanly.

### 2. `src/screens/ProjectDirectoryScreen.tsx`
- In the New Project Draft modal (`parseProjectDraft` workflow):
  - Extract PDF pages client-side with existing `pdfjs-dist` into `pagesText[]` (max 12 pages) and send `{ pagesText }` to `aiApi.extractBrochure(...)`.
  - Pre-fill `officialName`, `developerName`, `locality`, `reraNumber`, `constructionStatus`, `expectedPossession`, `areaRange`, `priceRange`, `floorPlateDetails`, `parkingRatioDetails`, `liftDetails`, `hvacDetails`, `powerBackupDetails`, `waterStpDetails`, and `towers`.
  - Show `sourcePagesByField` badges, MahaRERA conflict warnings, and `duplicateProjectMatched` modal notice before submitting draft for approval.

### 3. `src/components/CentralizedMediaAdminPanel.tsx`
- On image file selection (before saving media record):
  - Call `aiApi.classifyPhoto({ data: base64DataUrl, mimeType, fileName, contextHint: selectedProjectName })`.
  - Auto-suggest `scope` (`PROJECT` / `TOWER` / `UNIT`), canonical `category`, and editable `altCaption`.
  - Keep `approvedForPublic = false` and `approvalStatus = 'Pending Review'` locked until human admin clicks Approve.

### 4. `src/screens/CallIntelligenceScreen.tsx` & `src/screens/ClientMatcherScreen.tsx`
- In **Call Intelligence**: Add **"Extract Lead Brief (EN / HI / MR)"** action calling `aiApi.extractLead(notesOrTranscript)` to pre-fill `CrmLead` modal (`transaction`, `assetClass`, `locations`, `targetAreaSqFt`, `budgetMaxInr`, `urgency`).
- In **Client Matcher**: Route multilingual natural-language search queries (`"खराडी में 2000 sqft office lease"`, `"Baner showroom 3 Cr"`) to `aiApi.matchRequirements({ queryText })` and render scored cards showing `builtUpPsf`, `locationMatch` (`EXACT` / `NEARBY`), `reasons[]`, and `mismatchNotes[]` (`Price on Request` preserved when private).
