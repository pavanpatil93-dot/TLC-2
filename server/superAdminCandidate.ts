import type { Express, RequestHandler } from 'express';
import { isApprovalRole, type AuthenticatedPrincipal } from './roles.js';
import { createOperationalDashboardRouter, OPERATIONAL_DASHBOARD_PATH } from './superAdminOperationalRoute.js';
import type { createSuperAdminRuntime } from './superAdminRuntime.js';

export const PUBLICATION_PATH = '/api/admin/transactional-publication';
export type CandidateAuthority = {
  // Resolve the bearer against current provider session and persisted account scope.
  resolveSession(token: string): Promise<{sessionId:string; principal:AuthenticatedPrincipal} | null>;
};

export function mountCandidate(app: Express, runtime: ReturnType<typeof createSuperAdminRuntime>,
  authority: CandidateAuthority) {
  const resolve = authority.resolveSession.bind(authority);
  const authorize: RequestHandler = async (req,res,next) => {
    res.set('Cache-Control','private, no-store').vary('Authorization').vary('Cookie');
    const actor = req.principal;
    if (!actor || !req.accessToken) { res.sendStatus(401); return; }
    if (actor.status !== 'Active' || actor.tokenVerified !== true || !isApprovalRole(actor.role) ||
        !['Commercial','All Businesses'].includes(actor.division)) { res.sendStatus(403); return; }
    try {
      const session = await resolve(req.accessToken);
      const current = session?.principal;
      if (!session || typeof session.sessionId !== 'string' || !session.sessionId.trim() ||
          !current || !current.id || actor.id !== current.id || actor.role !== current.role ||
          actor.email !== current.email || current.tokenVerified !== true || current.status !== 'Active' ||
          !['Commercial','All Businesses'].includes(current.division) ||
          (actor.division === 'Commercial' && current.division !== 'Commercial')) {
        res.sendStatus(403); return;
      }
      req.principal = {...current};
    } catch { res.sendStatus(503); return; }
    next();
  };
  app.use(OPERATIONAL_DASHBOARD_PATH, authorize, createOperationalDashboardRouter(runtime.operationalReader));
  app.post(PUBLICATION_PATH, authorize, async (req,res) => {
    if (!req.is('application/json') || Object.keys(req.query).length) { res.sendStatus(400); return; }
    try {
      const result = await runtime.publish(req.principal,req.body);
      if (result.ok) {
        const {propertyId,version,publicEligible,auditId} = result;
        res.json({ok:true,propertyId,version,publicEligible,auditId});
        return;
      }
      const status = {INVALID_COMMAND:400, FORBIDDEN:403, NOT_FOUND:404, VERSION_CONFLICT:409,
        EVIDENCE_REQUIRED:422, INELIGIBLE:422, PERSISTENCE_MISMATCH:503, AUDIT_FAILED:503,
        CONTINUITY_FAILED:503, UNAVAILABLE:503}[result.code];
      res.status(status).json({ok:false,code:result.code});
    } catch { res.sendStatus(503); }
  });
  // Never fall through to a legacy writer while the isolated runtime owns publication.
  app.use(['/api/properties','/api/admin/cards','/api/admin/reverification',
    '/api/admin/incomplete-inventory','/api/admin/properties'], (req,res,next) => {
    if (['GET','HEAD','OPTIONS'].includes(req.method)) { next(); return; }
    res.set('Cache-Control','private, no-store').status(409).json({ok:false,code:'TRANSACTIONAL_PUBLICATION_REQUIRED'});
  });
}
