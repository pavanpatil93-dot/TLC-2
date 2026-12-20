# Backend Integration Patches (For ChatGPT / Server Integration)

Apply the following clean integration steps to connect `server/ai/` into TLC's existing Express backend (`server/app.ts`) and `package.json`.

---

## Patch 1: `package.json`

Add `@google/genai` to `"dependencies"` and optionally expose test scripts:

```diff
   "dependencies": {
     "@supabase/supabase-js": "^2.120.0",
+    "@google/genai": "^2.4.0",
     "@tesseract.js-data/eng": "1.0.0",
```

```diff
     "lint": "tsc --noEmit",
     "preview": "NODE_ENV=production tsx server.ts",
-    "test:projects": "tsx --test --test-reporter=dot tests/project-directory.test.ts"
+    "test:projects": "tsx --test --test-reporter=dot tests/project-directory.test.ts",
+    "test:ai": "tsx --test --test-reporter=dot tests/ai-intelligence.test.ts"
   },
```

Then install locally / on Render build:
```bash
npm install
```

---

## Patch 2: `server/app.ts`

1. Import `createAiRouter` from `./ai/index.js`:

```diff
 import { sanitizeNonAdminPropertyPayload } from './superAdminSubmissionPolicy.js';
+import { createAiRouter } from './ai/index.js';
```

2. Ensure Render reverse proxy IP resolution (if not already enabled in `server.ts` / `server/app.ts`):

```ts
app.set('trust proxy', 1);
```

3. Mount `/api/ai` inside `createTlcApiApp(deps: TlcServerDeps)` right after `createAuthMiddlewares(...)` is initialized:

```ts
  // Server-side Gemini Intelligence routes (auth + submitter/staff role + rate limiting enforced)
  app.use(
    '/api/ai',
    createAiRouter({
      authMiddleware: (req, res, next) => {
        requireAuth(req, res, () => {
          if (!req.auth || !canSubmitProperty(req.auth.role)) {
            res.status(403).json({
              ok: false,
              code: 'FORBIDDEN',
              message: 'Staff or approved submitter role required for AI endpoints.',
            });
            return;
          }
          next();
        });
      },
      getRateLimitKey: (req) => req.auth?.userId || req.ip || 'anonymous',
      getExistingInventory: async () => {
        const snapshot = await deps.db.getSnapshot?.();
        return snapshot?.properties ?? [];
      },
      getExistingProjects: async () => {
        const snapshot = await deps.db.getSnapshot?.();
        return snapshot?.projects ?? [];
      },
    })
  );
```

*(Note: verify exact `deps.db` method names in `server/db.ts` — e.g. `listProperties()` / `listProjects()` — and enforce `GET /api/ai/status` availability cleanly for authenticated staff.)*

---

## Patch 3: Security & Review Policy Before Persistence

1. **Human Review Lock:** Every property/brochure extraction returns `requiresHumanReview: true` and `approvalStatus: 'Pending Review'`. Never bypass `sanitizeNonAdminPropertyPayload` or `confirmPropertyPublication`.
2. **Media Approval Lock:** `classifyCommercialPropertyPhoto` always returns `approvedForPublic: false`, `approvalStatus: 'Pending Review'`, `watermarked: false`. Persist photos only via existing media admin endpoints.
3. **Price Privacy:** Do not overwrite `priceMode: 'on-request'` when applying AI-generated descriptions; `generateCommercialPropertyDescription` suppresses rupee values automatically when `priceMode === 'on-request'`.
