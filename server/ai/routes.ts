import express, { type NextFunction, type Request, type Response, type Router } from 'express';
import type { DirectoryProject, PropertyItem } from '../../src/types/tlc.js';
import type { GeminiInteractionsClient } from './client.js';
import { assertUsableGeminiConfig, type GeminiRuntimeConfig, getSafeGeminiStatus, loadGeminiConfig } from './config.js';
import { extractCommercialProjectBrochure } from './brochureExtractor.js';
import { generateCommercialPropertyDescription } from './descriptionGenerator.js';
import { extractClientRequirementAndLead, matchCommercialInventory } from './leadAndMatcher.js';
import { classifyCommercialPropertyPhoto } from './photoClassifier.js';
import {
  extractCommercialPropertyFromMedia,
  extractCommercialPropertyFromText,
  extractWhatsAppPropertyMessages,
} from './propertyExtractor.js';
import { extractShareIntakePackage } from './shareIntakeExtractor.js';
import { stripBase64FromResponse } from '../../src/utils/aiPropertyParser.js';
import {
  type AiRateLimiter,
  createAiRateLimiter,
  createAiRateLimitMiddleware,
} from './security.js';
import { AiModuleError, type ExistingInventorySummary } from './types.js';

export interface CreateAiRouterDeps {
  config?: GeminiRuntimeConfig;
  rateLimiter?: AiRateLimiter;
  clientOverride?: GeminiInteractionsClient;
  /** Optional auth middleware injected by ChatGPT's server/app.ts (e.g., requireAuth + staff/submitter role check). */
  authMiddleware?: (req: Request, res: Response, next: NextFunction) => void;
  /** Optional auth override solely for POST /extract-share-intake so brokers/owners/developers can extract drafts. */
  extractShareIntakeAuthMiddleware?: (req: Request, res: Response, next: NextFunction) => void;
  /** Optional rate-limit key resolver (e.g., req.auth?.userId || req.ip). */
  getRateLimitKey?: (req: Request) => string;
  /** Optional async providers for duplicate & matching checks against live Postgres inventory/projects. */
  getExistingInventory?: (req: Request) => Promise<readonly PropertyItem[]> | readonly PropertyItem[];
  getExistingProjects?: (req: Request) => Promise<readonly DirectoryProject[]> | readonly DirectoryProject[];
}

function toInventorySummaries(items: readonly PropertyItem[]): ExistingInventorySummary[] {
  return items.map((p) => ({
    id: p.id,
    propertyCode: p.propertyCode,
    projectName: p.projectName,
    location: p.location,
    unitNumber: p.unitNumber,
    carpetAreaSqFt: p.carpetAreaSqFt,
    tab: p.tab,
  }));
}

function handleAiRouteError(res: Response, err: unknown) {
  if (err instanceof AiModuleError) {
    res.status(err.statusCode).json({
      ok: false,
      code: err.code,
      message: err.message,
      retryable: err.retryable,
    });
    return;
  }
  const message = err instanceof Error ? err.message : 'Unexpected AI processing failure.';
  res.status(500).json({
    ok: false,
    code: 'AI_INTERNAL_ERROR',
    message,
  });
}

export function createAiRouter(deps: CreateAiRouterDeps = {}): Router {
  const router = express.Router();
  const resolveConfig = () => deps.config ?? loadGeminiConfig();
  const limiter =
    deps.rateLimiter ??
    createAiRateLimiter({
      rpmLimit: resolveConfig().rpmLimit,
      dailyLimit: resolveConfig().dailyLimit,
    });

  router.use(express.json({ limit: '16mb' }));

  if (deps.extractShareIntakeAuthMiddleware) {
    router.use((req, res, next) => {
      if (req.path === '/extract-share-intake') {
        deps.extractShareIntakeAuthMiddleware!(req, res, next);
        return;
      }
      if (deps.authMiddleware) {
        deps.authMiddleware(req, res, next);
        return;
      }
      next();
    });
  } else if (deps.authMiddleware) {
    router.use(deps.authMiddleware);
  }

  router.get('/status', (_req, res) => {
    res.json({
      ok: true,
      status: getSafeGeminiStatus(resolveConfig()),
    });
  });

  const requireUsableAiConfig = (_req: Request, res: Response, next: NextFunction) => {
    if (deps.clientOverride) {
      next();
      return;
    }
    try {
      assertUsableGeminiConfig(resolveConfig());
      next();
    } catch (err) {
      handleAiRouteError(res, err);
    }
  };

  const rateLimitMw = createAiRateLimitMiddleware(limiter, deps.getRateLimitKey);

  router.post('/extract-property', requireUsableAiConfig, rateLimitMw, async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const existing = deps.getExistingInventory ? await deps.getExistingInventory(req) : [];
      const result = await extractCommercialPropertyFromText(String(body.text ?? ''), {
        existingInventory: toInventorySummaries(existing),
        config: resolveConfig(),
        clientOverride: deps.clientOverride,
        channelHint: 'manual',
      });
      res.json({ ok: true, result });
    } catch (err) {
      handleAiRouteError(res, err);
    }
  });

  router.post('/extract-whatsapp', requireUsableAiConfig, rateLimitMw, async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const existing = deps.getExistingInventory ? await deps.getExistingInventory(req) : [];
      const result = await extractWhatsAppPropertyMessages(String(body.message ?? body.text ?? ''), {
        existingInventory: toInventorySummaries(existing),
        config: resolveConfig(),
        clientOverride: deps.clientOverride,
        channelHint: 'whatsapp',
      });
      res.json({ ok: true, result });
    } catch (err) {
      handleAiRouteError(res, err);
    }
  });

  router.post('/extract-document', requireUsableAiConfig, rateLimitMw, async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const kind = body.kind === 'pdf' ? 'pdf' : 'image';
      const existing = deps.getExistingInventory ? await deps.getExistingInventory(req) : [];
      const result = await extractCommercialPropertyFromMedia(
        {
          kind,
          data: typeof body.data === 'string' ? body.data : '',
          mimeType: typeof body.mimeType === 'string' ? body.mimeType : undefined,
          ocrTextHint: typeof body.ocrTextHint === 'string' ? body.ocrTextHint : undefined,
        },
        {
          existingInventory: toInventorySummaries(existing),
          config: resolveConfig(),
          clientOverride: deps.clientOverride,
          channelHint: 'ocr',
        }
      );
      res.json({ ok: true, result });
    } catch (err) {
      handleAiRouteError(res, err);
    }
  });

  router.post('/extract-brochure', requireUsableAiConfig, rateLimitMw, async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const pagesText = Array.isArray(body.pagesText)
        ? body.pagesText.filter((p): p is string => typeof p === 'string')
        : undefined;
      const pdfObj =
        body.pdf && typeof body.pdf === 'object' && !Array.isArray(body.pdf)
          ? {
              data: String((body.pdf as { data?: unknown }).data ?? ''),
              mimeType:
                typeof (body.pdf as { mimeType?: unknown }).mimeType === 'string'
                  ? ((body.pdf as { mimeType?: string }).mimeType)
                  : undefined,
            }
          : undefined;
      const existingProjects = deps.getExistingProjects ? await deps.getExistingProjects(req) : [];
      const result = await extractCommercialProjectBrochure({
        pagesText,
        pdf: pdfObj,
        existingProjects,
        config: resolveConfig(),
        clientOverride: deps.clientOverride,
      });
      res.json({ ok: true, result });
    } catch (err) {
      handleAiRouteError(res, err);
    }
  });

  router.post('/classify-photo', requireUsableAiConfig, rateLimitMw, async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const result = await classifyCommercialPropertyPhoto({
        image: {
          data: typeof body.data === 'string' ? body.data : '',
          mimeType: typeof body.mimeType === 'string' ? body.mimeType : undefined,
        },
        fileName: typeof body.fileName === 'string' ? body.fileName : undefined,
        contextHint: typeof body.contextHint === 'string' ? body.contextHint : undefined,
        config: resolveConfig(),
        clientOverride: deps.clientOverride,
      });
      res.json({ ok: true, result });
    } catch (err) {
      handleAiRouteError(res, err);
    }
  });

  router.post('/generate-description', requireUsableAiConfig, rateLimitMw, async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const result = await generateCommercialPropertyDescription(
        body as unknown as Parameters<typeof generateCommercialPropertyDescription>[0],
        {
          config: resolveConfig(),
          clientOverride: deps.clientOverride,
        }
      );
      res.json({ ok: true, result });
    } catch (err) {
      handleAiRouteError(res, err);
    }
  });

  router.post('/extract-lead', requireUsableAiConfig, rateLimitMw, async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const result = await extractClientRequirementAndLead(String(body.text ?? ''), {
        config: resolveConfig(),
        clientOverride: deps.clientOverride,
      });
      res.json({ ok: true, result });
    } catch (err) {
      handleAiRouteError(res, err);
    }
  });

  router.post('/match-requirements', requireUsableAiConfig, rateLimitMw, async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const suppliedInventory = Array.isArray(body.inventory)
        ? (body.inventory as PropertyItem[])
        : deps.getExistingInventory
          ? await deps.getExistingInventory(req)
          : [];
      const result = await matchCommercialInventory({
        queryText: typeof body.queryText === 'string' ? body.queryText : undefined,
        leadBrief:
          body.leadBrief && typeof body.leadBrief === 'object'
            ? (body.leadBrief as Parameters<typeof matchCommercialInventory>[0]['leadBrief'])
            : undefined,
        inventory: suppliedInventory,
        tolerancePercent:
          typeof body.tolerancePercent === 'number' ? body.tolerancePercent : undefined,
        includeNearby: typeof body.includeNearby === 'boolean' ? body.includeNearby : undefined,
        includeLandOrPlot:
          typeof body.includeLandOrPlot === 'boolean' ? body.includeLandOrPlot : undefined,
        limit: typeof body.limit === 'number' ? body.limit : undefined,
        config: resolveConfig(),
        clientOverride: deps.clientOverride,
      });
      res.json({ ok: true, result });
    } catch (err) {
      handleAiRouteError(res, err);
    }
  });

  router.post('/extract-share-intake', rateLimitMw, async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const pdfObj =
        body.pdf && typeof body.pdf === 'object' && !Array.isArray(body.pdf)
          ? {
              data: String((body.pdf as { data?: unknown }).data ?? ''),
              mimeType:
                typeof (body.pdf as { mimeType?: unknown }).mimeType === 'string'
                  ? (body.pdf as { mimeType?: string }).mimeType
                  : undefined,
              fileName:
                typeof (body.pdf as { fileName?: unknown }).fileName === 'string'
                  ? (body.pdf as { fileName?: string }).fileName
                  : undefined,
            }
          : undefined;
      const images = Array.isArray(body.images)
        ? body.images
            .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && !Array.isArray(item)))
            .map((item) => ({
              data: String(item.data ?? ''),
              mimeType: typeof item.mimeType === 'string' ? item.mimeType : undefined,
              fileName: typeof item.fileName === 'string' ? item.fileName : undefined,
            }))
        : undefined;
      const result = await extractShareIntakePackage({
        title: typeof body.title === 'string' ? body.title : undefined,
        text: typeof body.text === 'string' ? body.text : undefined,
        url: typeof body.url === 'string' ? body.url : undefined,
        instruction: typeof body.instruction === 'string' ? body.instruction : undefined,
        pdf: pdfObj,
        images,
        config: resolveConfig(),
        clientOverride: deps.clientOverride,
      });
      res.setHeader('Cache-Control', 'private, no-store');
      res.json({ ok: true, result: stripBase64FromResponse(result) });
    } catch (err) {
      handleAiRouteError(res, err);
    }
  });

  return router;
}
