// Read-only live release check. Usage: node scripts/audit-segment11-seo.mjs https://www.theleasingcompany.in
// No credentials, mutations, analytics events or private data collection.
const input = process.argv[2];
if (!input) throw new Error('Provide explicit HTTPS deployment origin');
const origin = new URL(input);
if (origin.protocol !== 'https:' || origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash ||
    !(/^(www\.)?theleasingcompany\.in$/.test(origin.hostname) || origin.hostname.endsWith('.vercel.app'))) {
  throw new Error('Expected TLC production or an explicit Vercel HTTPS origin');
}
const canonicalOrigin = 'https://www.theleasingcompany.in';
let failures = 0;
function check(condition, label) {
  console.log((condition ? 'PASS ' : 'FAIL ') + label);
  if (!condition) failures++;
}
async function read(path) {
  const response = await fetch(new URL(path, origin), { redirect: 'manual', signal: AbortSignal.timeout(15000) });
  // Do not follow cross-origin redirects or print payloads.
  return { response, body: await response.text() };
}
function noindex(response, body) {
  return /\bnoindex\b/i.test(response.headers.get('x-robots-tag') || '') ||
    [...body.matchAll(/<meta\b[^>]*>/gi)].some(([tag]) => /\bname\s*=\s*["'](?:robots|googlebot)["']/i.test(tag) && /\bnoindex\b/i.test(tag));
}
try {
  const robots = await read('/robots.txt');
  check(robots.response.ok && /^Sitemap:\s*https:\/\/www\.theleasingcompany\.in\/sitemap\.xml\s*$/mi.test(robots.body), 'robots canonical sitemap');
  const sitemap = await read('/sitemap.xml');
  const urls = [...sitemap.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
  check(sitemap.response.ok && /<urlset\b/.test(sitemap.body) && urls.length >= 3, 'sitemap XML response');
  check(new Set(urls).size === urls.length && urls.every(u => {
    try { const parsed = new URL(u); return parsed.origin === canonicalOrigin && !parsed.search && !parsed.hash &&
      (/^\/(?:properties|projects)(?:\/[^/]+)?\/?$/.test(parsed.pathname) || parsed.pathname === '/' || /^\/locations(?:\/[a-z0-9-]+)?\/?$/.test(parsed.pathname)); } catch { return false; }
  }), 'sitemap public canonical route allowlist');
  const property = urls.find(u => u.startsWith(canonicalOrigin + '/properties/'));
  const project = urls.find(u => u.startsWith(canonicalOrigin + '/projects/'));
  check(Boolean(property), 'at least one eligible property URL for runtime inspection');
  check(Boolean(project), 'at least one eligible project URL for runtime inspection');
  for (const [label, path] of [['homepage', '/'], ['property directory','/properties'], ['project directory','/projects'], ...(property ? [['property sample',new URL(property).pathname]] : []), ...(project ? [['project sample',new URL(project).pathname]] : [])]) {
    const {response,body} = await read(path);
    check(response.ok && !noindex(response,body) && /<title>[^<]+<\/title>/i.test(body), label + ' crawlable HTML');
    if (path === '/') {
      const header = response.headers.get('link') || '';
      check(header.includes('<' + canonicalOrigin + '/>; rel="canonical"') || /<link\b[^>]*rel=["']canonical["'][^>]*href=["']https:\/\/www\.theleasingcompany\.in\/["']/i.test(body), 'homepage canonical');
    } else {
      const canonical = [...body.matchAll(/<link\b[^>]*>/gi)].filter(([tag]) => /\brel=["']canonical["']/i.test(tag));
      check(canonical.length === 1 && canonical[0][0].includes(canonicalOrigin + path + '"'), label + ' canonical metadata');
    }
  }
  for (const path of ['/auth/reset-callback','/admin','/crm','/settings','/properties/segment11-nonexistent-fixture','/projects/segment11-nonexistent-fixture']) {
    const {response,body} = await read(path);
    check([401,403,404,410].includes(response.status) || noindex(response,body), path + ' excluded from indexing');
  }
} catch (error) {
  console.error('Runtime audit blocked:', error instanceof Error ? error.name : 'unknown error');
  failures++;
}
process.exitCode = failures ? 1 : 0;
