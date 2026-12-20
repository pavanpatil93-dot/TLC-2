import type { PropertyItem, PropertyMediaItem } from '../src/types/tlc.js';
import { isApprovalRole, type AuthenticatedPrincipal } from './roles.js';
import { decodeDataImageUrl, isSafePublicImageUrl } from './og.js';

/** Bind submitted photos to the server-owned listing identity; never transfer
 * another listing's photos or approve a submitter's unreviewed media. Project
 * and tower media remain scoped to the validated project, not duplicated into
 * the central library. */
export function bindPropertyMedia(
  input: unknown, listing: PropertyItem, actor: AuthenticatedPrincipal,
  requestId?: unknown, requestCode?: unknown,
): PropertyMediaItem[] | null {
  if (!Array.isArray(input) || input.length > 50) return null;
  const seen = new Set<string>();
  const approvedActor = actor.tokenVerified === true && actor.status === 'Active' && isApprovalRole(actor.role);
  const code = (v: unknown) => typeof v === 'string' ? v.trim().toUpperCase() : '';
  const output: PropertyMediaItem[] = [];
  for (const media of input) {
    if (!media || typeof media !== 'object' || typeof media.id !== 'string' || !media.id.trim() ||
        seen.has(media.id) || typeof media.url !== 'string' ||
        !(isSafePublicImageUrl(media.url) || (media.url.length <= 8_000_000 && decodeDataImageUrl(media.url)))) return null;
    const scope = media.scope || 'UNIT';
    if (!['UNIT','PROJECT','TOWER'].includes(scope)) return null;
    if (media.propertyId && media.propertyId !== listing.id && media.propertyId !== requestId) return null;
    if (media.propertyCode && ![code(listing.propertyCode),code(requestCode)].includes(code(media.propertyCode))) return null;
    if (media.projectId && media.projectId !== listing.projectId) return null;
    if (scope !== 'UNIT' && !listing.projectId) return null;
    if (scope === 'TOWER' && (!listing.towerName?.trim() ||
        (media.towerName && media.towerName.trim().toLowerCase() !== listing.towerName.trim().toLowerCase()))) return null;
    const approved = approvedActor && media.approvedForPublic === true && media.approvalStatus === 'Approved';
    output.push({
      ...media, scope,
      propertyId: listing.id, propertyCode: listing.propertyCode,
      projectId: listing.projectId, projectName: listing.projectName,
      towerName: scope === 'TOWER' ? listing.towerName : undefined,
      approvedForPublic: approved, approvalStatus: approved ? 'Approved' : 'Pending Review',
      approvedAt: approved ? new Date().toISOString() : undefined,
      approvedBy: approved ? actor.name : undefined,
    });
    seen.add(media.id);
  }
  return output;
}
