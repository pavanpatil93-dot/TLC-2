# TLC Gemini Intelligence — Render Environment Variables & Dependency Specification

## 1. Exact Dependency Requirement (`package.json`)

Add to `"dependencies"` in `package.json`:

```json
"@google/genai": "^2.4.0"
```

- **Verified Resolved Version:** `2.32.0` (verified on npm during Phase 2 probe).
- **Compatibility:** Supports `ai.interactions.create`, `response_format: { type: 'text', mime_type: 'application/json', schema }`, `generation_config.thinking_level`, multimodal `{ type: 'image' | 'document' }`, and `gemini-4-hydrogen` / `gemini-3.5-flash-lite` on `v1beta`.
- **Important:** Do **not** upgrade blindly to `@google/genai@latest` (`3.x`) without switching endpoint/auth config if relying on `2.x` `v1beta` defaults.

---

## 2. Render Production Environment Variables

Configure in **Render Dashboard → Service → Environment**. **Never** expose any `GEMINI_*` variable via `VITE_*` or client bundles.

| Variable | Default | Production Recommendation (Render) | Purpose |
| :--- | :--- | :--- | :--- |
| `GEMINI_API_KEY` | *(required for live AI)* | Server secret from active free-tier AI Studio project | Authenticates `GoogleGenAI` server-side only |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | `gemini-3.5-flash-lite` (default, ~0.6–2.5s) or `gemini-4-hydrogen` (~16–196s free tier) | Verified free-tier-eligible model selector |
| `GEMINI_TIMEOUT_MS` | `20000` | `20000` (clamped `2000`–`45000`) | Prevents Render HTTP proxy timeout hangs |
| `GEMINI_RPM_LIMIT` | `12` | `12` | Per-caller sliding-window RPM cap protecting free-tier RPM |
| `GEMINI_DAILY_LIMIT` | `200` | `200` | Per-caller 24h cap protecting free-tier RPD quota |
| `GEMINI_MAX_RETRIES` | `1` | `1` (max `2`) | Bounded retry for transient `429`/`503` (disabled on timeouts & `402`) |

### `.env.example` Addition (No Secrets)
```dotenv
# Gemini Server-Side AI Intelligence (Render / Node server only — never prefix with VITE_)
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_TIMEOUT_MS=20000
GEMINI_RPM_LIMIT=12
GEMINI_DAILY_LIMIT=200
GEMINI_MAX_RETRIES=1
```

---

## 3. Model Policy & Paid-Model Protection
- **Allowed Free-Tier Models (`server/ai/config.ts`):**
  - `gemini-3.5-flash-lite` (Default — ultra-low-latency multimodal text/image/PDF + structured JSON, ~0.6–2.5s live response)
  - `gemini-4-hydrogen` (Optional high-capacity 1M-context free-tier model via `GEMINI_MODEL=gemini-4-hydrogen`; higher latency on free tier)
- **Explicitly Blocked Paid-Only Models:** `gemini-4-carbon`, `gemini-4-neon`, `gemini-4-argon`, `gemini-3-pro-image`, `gemini-nano-banana-3`, `gemini-3.1-flash-lite-image`, `gemini-omni-1.2-flash`, `genie-4`, `lyria-4`, `lyria-3.5`, `lyria-3-clip-preview`.
- **Explicitly Blocked Deprecated Models:** `gemini-1.5-*`, `gemini-2.0-*`, `gemini-pro`.
- Any unverified model string causes `validateFreeTierGeminiModel()` to fail closed (`INVALID_MODEL`, HTTP `400`).

---

## 4. Render Proxy & Rate-Limiter Guidance
- Ensure Express sets `app.set('trust proxy', 1)` (if not already set) so `req.ip` reflects the real client IP behind Render's load balancer when `getRateLimitKey` falls back to `req.ip`.
- Pass `getRateLimitKey: (req) => req.auth?.userId || req.ip || 'anonymous'` in `createAiRouter(...)` so authenticated staff users are rate-limited cleanly per user account.
- In-memory rate limiter prunes expired daily buckets whenever active key count exceeds 500 entries, preventing unbounded heap growth on long-lived Render containers.
