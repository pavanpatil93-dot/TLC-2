export interface NewsFeedSource {
  id: string;
  name: string;
  url: string;
  defaultCategory: 'Infrastructure' | 'Commercial' | 'Policy & RERA' | 'Market Pulse';
}

const GOOGLE_NEWS_RSS = (query: string) =>
  `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-IN&gl=IN&ceid=IN:en`;

/**
 * Configurable RSS source list for Pune & Maharashtra real estate and infrastructure news.
 * Uses Google News RSS search feeds (lightweight XML, zero headless browsers).
 */
export const PUNE_NEWS_SOURCES: readonly NewsFeedSource[] = [
  {
    id: 'pune-commercial-office',
    name: 'Google News — Pune Commercial',
    url: GOOGLE_NEWS_RSS('"Pune" ("real estate" OR "commercial" OR "office" OR "IT park" OR "GCC") when:3d'),
    defaultCategory: 'Commercial',
  },
  {
    id: 'pune-infrastructure',
    name: 'Google News — Pune Infra',
    url: GOOGLE_NEWS_RSS('"Pune" ("metro" OR "ring road" OR "Purandar airport" OR "PMRDA" OR "MSRDC") when:3d'),
    defaultCategory: 'Infrastructure',
  },
  {
    id: 'maharashtra-rera-policy',
    name: 'Google News — MahaRERA & Policy',
    url: GOOGLE_NEWS_RSS('("MahaRERA" OR "ready reckoner" OR "stamp duty") ("Pune" OR "Maharashtra") when:3d'),
    defaultCategory: 'Policy & RERA',
  },
];

export const PUNE_MICRO_MARKETS = [
  'Kharadi',
  'Hinjewadi',
  'Baner',
  'Balewadi',
  'Wakad',
  'Viman Nagar',
  'Koregaon Park',
  'Kalyani Nagar',
  'Yerawada',
  'Magarpatta',
  'Hadapsar',
  'Wagholi',
  'Shivajinagar',
  'Deccan',
  'Aundh',
  'Pashan',
  'Tathawade',
  'Punawale',
  'Moshi',
  'Chakan',
  'Talegaon',
  'Pimpri',
  'Chinchwad',
  'PCMC',
  'Mundhwa',
  'Keshav Nagar',
  'Bavdhan',
  'Sus',
  'Mahalunge',
  'Purandar',
  'Lonavala',
  'Sanaswadi',
  'Ranjangaon',
] as const;
