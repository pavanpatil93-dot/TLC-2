export type CommercialToolCategory = 'For Tenants' | 'For Investors' | 'Market Intelligence';

export type CommercialToolBadge = 'Popular' | 'New' | 'Live Data';

export type CommercialToolIconName =
  | 'users'
  | 'file-text'
  | 'trending-up'
  | 'hammer'
  | 'scale'
  | 'bar-chart';

export interface CommercialToolDefinition {
  id: string;
  title: string;
  subtitle: string;
  route: string;
  category: CommercialToolCategory;
  badge: CommercialToolBadge;
  estimatedTime: string;
  iconName: CommercialToolIconName;
  available: boolean;
}

export const COMMERCIAL_TOOLS_CATALOG: readonly CommercialToolDefinition[] = [
  {
    id: 'space-calculator',
    title: 'Office Space & Seating Calculator',
    subtitle:
      'Convert headcount, cabins, meeting rooms, and layout density into recommended Pune carpet & built-up sq.ft. with live rent estimates.',
    route: '/space-calculator',
    category: 'For Tenants',
    badge: 'Popular',
    estimatedTime: '30 sec',
    iconName: 'users',
    available: true,
  },
  {
    id: 'lease-cost-calculator',
    title: 'Maharashtra Lease & Stamp Duty Calculator',
    subtitle:
      'Estimate Leave & License stamp duty (0.25%), registration, GST, upfront move-in cashflow, and 5-year annual rent escalation schedules.',
    route: '/lease-cost-calculator',
    category: 'For Tenants',
    badge: 'New',
    estimatedTime: '45 sec',
    iconName: 'file-text',
    available: true,
  },
  {
    id: 'pre-leased-calculator',
    title: 'Pre-Leased 9-Year ROI & Yield Analyzer',
    subtitle:
      'Model gross & net yield, 15% 3-year corporate escalations, cumulative rent recovered, payback period, and projected exit value.',
    route: '/pre-leased-calculator',
    category: 'For Investors',
    badge: 'Popular',
    estimatedTime: '45 sec',
    iconName: 'trending-up',
    available: true,
  },
  {
    id: 'fitout-calculator',
    title: 'Fit-Out CapEx vs. Furnished Break-Even',
    subtitle:
      'Compare Warm/Bare Shell + interior fit-out CapEx against Plug-and-Play furnished office rent with itemized CapEx breakdown & break-even month.',
    route: '/fitout-calculator',
    category: 'For Tenants',
    badge: 'New',
    estimatedTime: '30 sec',
    iconName: 'hammer',
    available: true,
  },
  {
    id: 'lease-vs-buy-calculator',
    title: 'Commercial Lease vs. Buy Analyzer',
    subtitle:
      'Weigh commercial ownership EMIs, down payment, and net equity built against escalated lease outflows over a 5–10 year horizon.',
    route: '/lease-vs-buy-calculator',
    category: 'For Investors',
    badge: 'New',
    estimatedTime: '60 sec',
    iconName: 'scale',
    available: true,
  },
  {
    id: 'compare-locations',
    title: 'Pune Micro-Market Comparison',
    subtitle:
      'Compare live lease & sale PSF benchmarks, active supply depth, and Grade-A buildings side-by-side across Kharadi, Baner, Hinjewadi & more.',
    route: '/compare-locations',
    category: 'Market Intelligence',
    badge: 'Live Data',
    estimatedTime: '20 sec',
    iconName: 'bar-chart',
    available: true,
  },
] as const;

export const COMMERCIAL_TOOL_CATEGORIES: readonly ('All Tools' | CommercialToolCategory)[] = [
  'All Tools',
  'For Tenants',
  'For Investors',
  'Market Intelligence',
] as const;

/**
 * Generates valid CollectionPage + ItemList JSON-LD structured data for /tools.
 */
export function buildToolsHubJsonLd(
  baseUrl = 'https://www.theleasingcompany.in',
  activeTools: readonly CommercialToolDefinition[] = COMMERCIAL_TOOLS_CATALOG.filter((t) => t.available)
): Record<string, unknown> {
  const origin = String(baseUrl || 'https://www.theleasingcompany.in').replace(/\/+$/, '');
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'Pune Commercial Real Estate Calculators & Tools',
    description:
      'Interactive Pune commercial real estate calculators for office space sizing, Maharashtra stamp duty, pre-leased ROI, fit-out CapEx break-even, lease vs. buy, and micro-market PSF comparison.',
    url: `${origin}/tools`,
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: activeTools.length,
      itemListElement: activeTools.map((tool, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: tool.title,
        description: tool.subtitle,
        url: `${origin}${tool.route}`,
      })),
    },
  };
}
