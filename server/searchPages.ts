import {isPrivateProjectDraft} from './projectDraft.js';
import { isProjectPubliclyVisible } from './projectCleanup.js';
import type { TlcDataRepository } from './db.js';
import { isVerifiedPublicAvailable } from './projections.js';
import { escapeHtmlAttr } from './og.js';

export const site = 'https://www.theleasingcompany.in';

export async function directoryLinks(db: TlcDataRepository, kind: 'properties' | 'projects') {
  if (kind === 'properties') {
    return (await db.listProperties()).filter(isVerifiedPublicAvailable).map(p => ({
      path: '/properties/' + encodeURIComponent((p.propertyCode || p.id).trim().toLowerCase()),
      label: [p.projectName, p.location, p.propertyType, p.transactionType, p.propertyCode].filter(Boolean).join(' · ')
    }));
  }
  return (await db.listProjects()).filter(p => p.division === 'Commercial' && !isPrivateProjectDraft(p) && isProjectPubliclyVisible(p as any)).map(p => ({
    path: '/projects/' + encodeURIComponent(p.id),
    label: [p.officialName, p.locality].filter(Boolean).join(' · ')
  }));
}

export async function sitemap(db: TlcDataRepository) {
  const [properties, projects] = await Promise.all([directoryLinks(db,'properties'), directoryLinks(db,'projects')]);
  const paths = new Set(['/', '/properties', '/projects', '/shorts', '/flex', '/services', '/calculators', '/intelligence', ...properties.map(x => x.path), ...projects.map(x => x.path)]);
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    Array.from(paths, path => '<url><loc>' + escapeHtmlAttr(site + path) + '</loc></url>').join('\n') + '\n</urlset>';
}
