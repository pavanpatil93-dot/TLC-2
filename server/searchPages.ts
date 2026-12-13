import type { TlcDataRepository } from './db.js';
import { isVerifiedPublicAvailable } from './projections.js';
import { escapeHtmlAttr, slugifyText } from './og.js';
import { CANONICAL_PUNE_LOCATIONS } from '../src/utils/matching.js';
import { formatIndianCurrency, formatNumber, isRentalTab, primaryAmountForProperty } from '../src/utils/calculations.js';
import { InventoryTab, type PropertyItem } from '../src/types/tlc.js';

export const site = 'https://www.theleasingcompany.in';

export async function directoryLinks(db: TlcDataRepository, kind: 'properties' | 'projects') {
  if (kind === 'properties') {
    return (await db.listProperties()).filter(isVerifiedPublicAvailable).map(p => ({
      path: '/properties/' + encodeURIComponent((p.propertyCode || p.id).trim().toLowerCase()),
      label: [p.projectName, p.location, p.propertyType, p.transactionType, p.propertyCode].filter(Boolean).join(' · ')
    }));
  }
  return (await db.listProjects()).filter(p => p.division === 'Commercial').map(p => ({
    path: '/projects/' + encodeURIComponent(p.id),
    label: [p.officialName, p.locality].filter(Boolean).join(' · ')
  }));
}

export async function sitemap(db: TlcDataRepository) {
  const [properties, projects] = await Promise.all([directoryLinks(db,'properties'), directoryLinks(db,'projects')]);
  const locations = await locationInventory(db);
  const paths = new Set(['/', '/properties', '/projects', ...(locations.length ? ['/locations', ...locations.map(x => '/locations/' + x.slug)] : []), ...properties.map(x => x.path), ...projects.map(x => x.path)]);
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    Array.from(paths, path => '<url><loc>' + escapeHtmlAttr(site + path) + '</loc></url>').join('\n') + '\n</urlset>';
}

type LocationGroup = { name: string; slug: string; properties: PropertyItem[] };
async function locationInventory(db: TlcDataRepository): Promise<LocationGroup[]> {
  const publicItems = (await db.listProperties()).filter(isVerifiedPublicAvailable);
  return CANONICAL_PUNE_LOCATIONS.map(name => ({
    name, slug: slugifyText(name),
    properties: publicItems.filter(p => p.location.trim().toLowerCase() === name.toLowerCase())
  })).filter(group => group.properties.length > 0);
}

const h = escapeHtmlAttr;
export async function renderLocationPage(db: TlcDataRepository, slug?: string): Promise<{ status: number; html: string }> {
  const groups = await locationInventory(db);
  const group = slug ? groups.find(g => g.slug === slug.toLowerCase()) : undefined;
  const known = !slug || Boolean(group);
  const title = group ? `Commercial Property in ${group.name}, Pune | The Leasing Company` : known ? 'Commercial Properties by Location in Pune | The Leasing Company' : 'Location currently unavailable | The Leasing Company';
  const description = group ? `Explore ${group.properties.length} TLC verified commercial listings in ${group.name}, Pune. Compare available offices, retail and pre-leased investments by area and asking price.` : 'Browse Pune commercial property listings by locality and contact The Leasing Company for availability.';
  const canonical = site + '/locations' + (group ? '/' + group.slug : '');
  const links = groups.map(g => `<li><a href="/locations/${h(g.slug)}">${h(g.name)} <span>(${g.properties.length})</span></a></li>`).join('');
  const cards = (group?.properties || []).map(p => {
    const rental = isRentalTab(p.tab);
    const deal = p.tab === InventoryTab.PRE_LEASED ? 'Pre-leased investment' : rental ? 'For lease' : 'For sale';
    const url = '/properties/' + encodeURIComponent((p.propertyCode || p.id).trim().toLowerCase());
    const area = p.carpetAreaSqFt > 0 ? formatNumber(p.carpetAreaSqFt) + ' sq.ft carpet' : p.builtUpAreaSqFt && p.builtUpAreaSqFt > 0 ? formatNumber(p.builtUpAreaSqFt) + ' sq.ft built-up' : 'Area on request';
    const price = formatIndianCurrency(primaryAmountForProperty(p), rental);
    return `<article><p class="eyebrow">${h(deal)} · ${h(p.propertyCode)}</p><h2><a href="${h(url)}">${h(p.projectName)}</a></h2><p>${h(p.propertyType)} · ${h(area)}</p><strong>${h(price)}</strong><p><a href="${h(url)}">View property details →</a></p></article>`;
  }).join('');
  const wa = 'https://wa.me/919766880099?text=' + encodeURIComponent('Hi TLC, I am looking for commercial property ' + (group ? 'in ' + group.name + ', Pune.' : 'in Pune.'));
  const schema = JSON.stringify({"@context":"https://schema.org","@type":"CollectionPage",name:title,description,url:canonical,isPartOf:{"@id":site + "/#company"}}).replace(/</g,'\\u003c');
  return { status: known ? 200 : 404, html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${h(title)}</title><meta name="description" content="${h(description)}"><meta name="robots" content="${known && groups.length ? 'index, follow' : 'noindex, follow'}"><link rel="canonical" href="${h(canonical)}"><meta property="og:title" content="${h(title)}"><meta property="og:description" content="${h(description)}"><meta property="og:url" content="${h(canonical)}"><meta property="og:type" content="website"><meta property="og:image" content="${site}/assets/aistudio/6959.png_f92cc478.png"><script type="application/ld+json">${schema}</script><style> *{box-sizing:border-box}body{margin:0;background:#f8f7f4;color:#202629;font-family:system-ui,sans-serif;line-height:1.55}header{background:#202629;color:white;padding:18px 5%}header a{color:white;font-weight:700}main{max-width:1080px;margin:auto;padding:24px 16px}nav{display:flex;gap:16px;flex-wrap:wrap}a{color:#9b3913;text-decoration:none}a:hover{text-decoration:underline}h1{font-size:clamp(24px,4vw,36px);line-height:1.15}h2{font-size:18px;margin:4px 0}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr));gap:12px}article,section{background:#fff;border:1px solid #e6e3dd;border-radius:12px;padding:16px}section{margin-top:24px}article p{font-size:14px;margin:8px 0}.eyebrow{color:#646d72}.cta{display:inline-block;background:#166534;color:white;border-radius:8px;padding:10px 16px;font-weight:700}ul{display:flex;flex-wrap:wrap;gap:12px 24px;padding-left:18px}footer{max-width:1080px;margin:auto;padding:16px;color:#646d72;font-size:13px}</style></head><body><header><a href="/">The Leasing Company · Pune</a></header><main><nav aria-label="Main navigation"><a href="/">Home</a><a href="/properties">All properties</a><a href="/projects">Commercial projects</a><a href="/locations">Locations</a></nav><h1>${h(group ? 'Commercial properties in ' + group.name + ', Pune' : known ? 'Browse commercial properties by location' : 'No current listings for this location')}</h1><p>${h(description)}</p><a class="cta" href="${h(wa)}">Send your requirement on WhatsApp</a>${group ? '<p>Asking prices and availability are subject to confirmation.</p><div class="grid">' + cards + '</div>' : ''}<section><h2>Explore Pune locations with verified listings</h2>${links ? '<ul>' + links + '</ul>' : '<p>No location inventory currently available. Send your requirement to TLC.</p>'}</section></main><footer>The Leasing Company · Commercial real estate in Pune</footer></body></html>` };
}
