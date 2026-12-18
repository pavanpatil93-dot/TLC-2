import type { Request, Response, NextFunction } from 'express';
import { extractCommercialPropertyFromText } from './propertyExtractor.js';
import { loadGeminiConfig } from './config.js';
import { createAiRateLimiter, redactConfidentialContactsForModel } from './security.js';

// Pilot is deliberately opt-in, explicitly confirmed and limited to reviewable
// non-confidential text. No raw photos, PDFs, client records or private inventory.
export function createSafeTextIntake(env: NodeJS.ProcessEnv = process.env,
  extract = extractCommercialPropertyFromText) {
  const config = loadGeminiConfig(env);
  const enabled = env.TLC_GEMINI_TEXT_INTAKE_ENABLED === 'true' &&
    config.apiKeyConfigured && config.modelValidForFreeTier;
  // Shared process cap, not per-user multiplication of the provider quota.
  const limiter = createAiRateLimiter({rpmLimit:config.rpmLimit,dailyLimit:config.dailyLimit});
  const status = (_req:Request,res:Response) => res.json({ok:true,enabled});
  const handle = async (req:Request,res:Response,_next:NextFunction) => {
    if (!enabled) {res.status(503).json({ok:false,code:'AI_DISABLED'});return;}
    const text = req.body?.text;
    if (req.body?.confirmNoConfidentialData !== true || typeof text !== 'string' ||
      !text.trim() || text.length > 6000) {
      res.status(400).json({ok:false,code:'AI_INPUT_INVALID'});return;
    }
    try {
      const safe = redactConfidentialContactsForModel(text,6000);
      if (safe.security.redactedItemsCount || safe.security.injectionSignalsDetected.length) {
        res.status(400).json({ok:false,code:'AI_REMOVE_CONFIDENTIAL_DATA'});return;
      }
      const quota = limiter.consume('tlc-shared-text-pilot');
      if (!quota.allowed) {
        res.setHeader('Retry-After',String(quota.retryAfterSec));
        res.status(429).json({ok:false,code:'AI_QUOTA_REACHED'});return;
      }
      const result = await extract(text,{config:{...config,maxRetries:0}});
      const x = result.extracted;
      // Only bounded numeric suggestions; never return private model text or upstream errors.
      const suggestions:Record<string,string> = {};
      function add(k:string,v:number|null) {
        if(typeof v==='number' && Number.isFinite(v) && v>0 && v<=1e12) suggestions[k]=String(v);
      }
      add('carpet',x.carpetAreaSqFt);add('built',x.builtUpAreaSqFt);add('saleable',x.saleableAreaSqFt);
      add('power',x.powerLoadKw);add('height',x.ceilingHeightFt);add('seats',x.workstations);
      add('cabins',x.cabins);add('tenure',x.leaseTenureMonths);add('lock',x.lockInMonths);add('free',x.rentFreeDays);
      // Financial suggestions must match the detected transaction and public-price policy.
      if(x.priceMode==='public') {
        if(x.transactionType==='Lease')add('rent',x.rent);
        if(x.transactionType==='Sale'||x.transactionType==='Pre-Leased Sale')add('sale',x.priceSale);
      }
      // Conflicting values are never offered for auto-fill.
      if(result.conflicts.length) {
        res.json({ok:true,suggestions:{},usedFallback:result.usedFallback,hasConflicts:true});return;
      }
      res.json({ok:true,suggestions,usedFallback:result.usedFallback,hasConflicts:false});
    } catch {
      res.status(503).json({ok:false,code:'AI_UNAVAILABLE'});
    }
  };
  return {status,handle};
}
