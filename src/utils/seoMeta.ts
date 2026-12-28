export interface PageSeoMetaInput {
  title?: string;
  description?: string;
  canonicalUrl?: string;
  ogImage?: string;
  noindex?: boolean;
  jsonLd?: Record<string, unknown> | null;
}

const FORBIDDEN_SEO_VAULT_KEYS = new Set([
  'ownername',
  'ownerphone',
  'owneremail',
  'brokername',
  'brokerphone',
  'brokeremail',
  'cpname',
  'cpphone',
  'pocname',
  'pocphone',
  'unitnumber',
  'unit_number',
  'tenantbrandprivate',
  'tenant_brand_private',
  'privatenotes',
  'private_notes',
  'contactsvault',
  'contacts_vault',
  'senderphone',
  'sender_phone',
  'confidential',
  'vault',
]);

/**
 * Recursively strips all private/vault keys before JSON-LD leaves for the DOM.
 */
export function stripSeoVaultFields<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripSeoVaultFields(item)) as unknown as T;
  }
  if (!value || typeof value !== 'object') {
    return value;
  }
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (FORBIDDEN_SEO_VAULT_KEYS.has(key.toLowerCase())) {
      continue;
    }
    if (val === undefined) continue;
    out[key] = stripSeoVaultFields(val);
  }
  return out as T;
}

export interface ProjectJsonLdInput {
  name: string;
  locality: string;
  url: string;
  description: string;
  developerName?: string | null;
  reraNumber?: string | null;
  imageUrl?: string | null;
  [extra: string]: unknown;
}

export function buildVaultSafeProjectJsonLd(input: ProjectJsonLdInput): Record<string, unknown> {
  const safeImage =
    typeof input.imageUrl === 'string' && /^https:\/\//i.test(input.imageUrl.trim())
      ? input.imageUrl.trim()
      : null;
  const safeRera =
    typeof input.reraNumber === 'string' && input.reraNumber.trim()
      ? input.reraNumber.trim()
      : null;
  const safeDev =
    typeof input.developerName === 'string' && input.developerName.trim()
      ? input.developerName.trim()
      : null;

  const raw: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': ['Place', 'CommercialProperty'],
    name: `${input.name} — Commercial Properties in ${input.locality}, Pune`,
    url: input.url,
    description: input.description,
    address: {
      '@type': 'PostalAddress',
      addressLocality: input.locality || 'Pune',
      addressRegion: 'Maharashtra',
      addressCountry: 'IN',
    },
    ...(safeImage ? { image: safeImage } : {}),
    ...(safeRera
      ? {
          identifier: {
            '@type': 'PropertyValue',
            name: 'MahaRERA',
            value: safeRera,
          },
        }
      : {}),
    ...(safeDev
      ? {
          provider: {
            '@type': 'Organization',
            name: safeDev,
          },
        }
      : {}),
  };

  return stripSeoVaultFields(raw);
}

export interface PropertyJsonLdInput {
  title: string;
  locality: string;
  url: string;
  description: string;
  transactionType: 'Lease' | 'Sale' | 'Pre-Leased' | string;
  areaSqFt?: number | null;
  priceInr?: number | null;
  imageUrl?: string | null;
  [extra: string]: unknown;
}

export function buildVaultSafePropertyJsonLd(input: PropertyJsonLdInput): Record<string, unknown> {
  const safeImage =
    typeof input.imageUrl === 'string' && /^https:\/\//i.test(input.imageUrl.trim())
      ? input.imageUrl.trim()
      : null;
  const area = Number(input.areaSqFt || 0);
  const price = Number(input.priceInr || 0);

  const raw: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'RealEstateListing',
    name: input.title,
    url: input.url,
    description: input.description,
    address: {
      '@type': 'PostalAddress',
      addressLocality: input.locality || 'Pune',
      addressRegion: 'Maharashtra',
      addressCountry: 'IN',
    },
    ...(safeImage ? { image: safeImage } : {}),
    ...(area > 0
      ? {
          floorSize: {
            '@type': 'QuantitativeValue',
            value: area,
            unitCode: 'FTK',
            unitText: 'sq.ft.',
          },
        }
      : {}),
    ...(price > 0
      ? {
          offers: {
            '@type': 'Offer',
            price,
            priceCurrency: 'INR',
            availability: 'https://schema.org/InStock',
          },
        }
      : {}),
    additionalProperty: {
      '@type': 'PropertyValue',
      name: 'Transaction Type',
      value: input.transactionType,
    },
  };

  return stripSeoVaultFields(raw);
}

const DEFAULT_SCHEMA_ID = 'tlc-page-schema';

/**
 * Updates document.title, description, canonical, robots, OG tags, and a single
 * clean JSON-LD script block. Returns a cleanup function restoring prior state.
 */
export function applyPageSeoMeta(input: PageSeoMetaInput): () => void {
  if (typeof document === 'undefined') {
    return () => {};
  }

  const prevTitle = document.title;
  const restoreFns: Array<() => void> = [];

  const upsertMeta = (attr: 'name' | 'property', key: string, content: string) => {
    let el = document.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
    const created = !el;
    const prev = el?.getAttribute('content') ?? null;
    if (!el) {
      el = document.createElement('meta');
      el.setAttribute(attr, key);
      document.head.appendChild(el);
    }
    el.setAttribute('content', content);
    restoreFns.push(() => {
      if (created) el?.remove();
      else if (prev !== null) el?.setAttribute('content', prev);
      else el?.removeAttribute('content');
    });
  };

  if (input.title) {
    document.title = input.title;
    upsertMeta('property', 'og:title', input.title);
  }
  if (input.description) {
    upsertMeta('name', 'description', input.description);
    upsertMeta('property', 'og:description', input.description);
  }
  if (input.ogImage && /^https:\/\//i.test(input.ogImage)) {
    upsertMeta('property', 'og:image', input.ogImage);
  }
  if (typeof input.noindex === 'boolean') {
    upsertMeta('name', 'robots', input.noindex ? 'noindex, follow' : 'index, follow');
  }

  if (input.canonicalUrl) {
    let canonicalLink = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    const createdCanonical = !canonicalLink;
    const prevHref = canonicalLink?.getAttribute('href') ?? null;
    if (!canonicalLink) {
      canonicalLink = document.createElement('link');
      canonicalLink.rel = 'canonical';
      document.head.appendChild(canonicalLink);
    }
    const cleanCanonical = input.canonicalUrl
      .replace(/([?&])ref=cp(?:_[^&#]*)?(&|#|$)/i, (_m, p1, p2) => (p2 === '&' ? p1 : p2))
      .replace(/[?&]$/, '');
    canonicalLink.href = cleanCanonical;
    restoreFns.push(() => {
      if (createdCanonical) canonicalLink?.remove();
      else if (prevHref) canonicalLink!.href = prevHref;
    });
  }

  if (input.jsonLd !== undefined) {
    const existing = document.getElementById(DEFAULT_SCHEMA_ID) as HTMLScriptElement | null;
    const prevText = existing?.text ?? null;
    if (input.jsonLd === null) {
      existing?.remove();
    } else {
      let scriptEl = existing;
      if (!scriptEl) {
        scriptEl = document.createElement('script');
        scriptEl.id = DEFAULT_SCHEMA_ID;
        scriptEl.type = 'application/ld+json';
        document.head.appendChild(scriptEl);
      }
      scriptEl.text = JSON.stringify(stripSeoVaultFields(input.jsonLd));
    }
    restoreFns.push(() => {
      const node = document.getElementById(DEFAULT_SCHEMA_ID) as HTMLScriptElement | null;
      if (prevText === null) node?.remove();
      else if (node) node.text = prevText;
    });
  }

  return () => {
    document.title = prevTitle;
    for (let i = restoreFns.length - 1; i >= 0; i -= 1) {
      restoreFns[i]();
    }
  };
}
