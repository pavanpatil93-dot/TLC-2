import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  deduplicateAndRankItems,
  isRelevantPuneRealEstateItem,
  normalizeTitleKey,
  parseRssXml,
  slugifyNewsTitle,
  validatePointwiseBrief,
} from '../server/news/puneNewsPipeline.js';
import {
  buildNanoBananaPrompt,
  generateAndUploadNanoBananaImage,
} from '../server/news/nanoBananaImage.js';
import {
  buildNewsArticleJsonLd,
  buildWhatsAppShareUrl,
  NewsHubScreen,
  type PublicNewsArticle,
} from '../src/screens/NewsHubScreen.js';

const SAMPLE_RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <item>
    <title>Pune Metro Line 3 Hinjewadi to Shivajinagar completes trial run - Times of India</title>
    <link>https://example.com/pune-metro-line-3</link>
    <description><![CDATA[Trial runs cover 23 km corridor serving Hinjewadi IT Park and Baner.]]></description>
    <pubDate>Mon, 28 Dec 2026 06:00:00 GMT</pubDate>
  </item>
  <item>
    <title>Pune Metro Line 3 Hinjewadi-Shivajinagar completes trial run - Mint</title>
    <link>https://example.com/pune-metro-line-3-dup</link>
    <description>Duplicate coverage of the same metro line 3 update.</description>
    <pubDate>Mon, 28 Dec 2026 06:30:00 GMT</pubDate>
  </item>
  <item>
    <title>Cricket match ends in thriller in Mumbai - Sports Daily</title>
    <link>https://example.com/cricket</link>
    <description>Sports news unrelated to real estate.</description>
    <pubDate>Mon, 28 Dec 2026 07:00:00 GMT</pubDate>
  </item>
  <item>
    <title>Kharadi commercial office leasing hits 2.5 msf in Q4 - Economic Times</title>
    <link>https://example.com/kharadi-leasing</link>
    <description>GCCs expand Grade-A office footprint across Kharadi and Magarpatta.</description>
    <pubDate>Mon, 28 Dec 2026 05:00:00 GMT</pubDate>
  </item>
  <item>
    <title>MSRDC speeds up Purandar Airport and Pune Outer Ring Road land acquisition - Indian Express</title>
    <link>https://example.com/purandar-ring-road</link>
    <description>170 km Outer Ring Road and Purandar Airport advance under MSRDC.</description>
    <pubDate>Mon, 28 Dec 2026 04:00:00 GMT</pubDate>
  </item>
  <item>
    <title>MahaRERA mandates stricter compliance for Pune commercial projects - HT</title>
    <link>https://example.com/maharera-pune</link>
    <description>MahaRERA announces new quarterly disclosure rules in Maharashtra.</description>
    <pubDate>Mon, 28 Dec 2026 03:00:00 GMT</pubDate>
  </item>
</channel></rss>`;

test('parseRssXml extracts items and strips trailing publisher suffix', () => {
  const items = parseRssXml(SAMPLE_RSS, {
    name: 'Google News',
    defaultCategory: 'Infrastructure',
  });
  assert.equal(items.length, 6);
  assert.equal(items[0].sourceName, 'Times of India');
  assert.equal(items[0].title, 'Pune Metro Line 3 Hinjewadi to Shivajinagar completes trial run');
  assert.equal(items[0].link, 'https://example.com/pune-metro-line-3');
});

test('isRelevantPuneRealEstateItem filters strictly for Pune/Maharashtra infra & real estate', () => {
  assert.equal(
    isRelevantPuneRealEstateItem({
      title: 'Pune Metro Line 3 trial run',
      description: 'Hinjewadi IT Park connectivity improves.',
    }),
    true
  );
  assert.equal(
    isRelevantPuneRealEstateItem({
      title: 'Cricket match ends in thriller in Mumbai',
      description: 'IPL warm-up game results.',
    }),
    false
  );
  assert.equal(
    isRelevantPuneRealEstateItem({
      title: 'Police arrest suspect in Pune robbery case',
      description: 'Crime report unrelated to real estate.',
    }),
    false
  );
});

test('deduplicateAndRankItems removes URL/title duplicates and caps at 3', () => {
  const items = parseRssXml(SAMPLE_RSS, {
    name: 'Google News',
    defaultCategory: 'Infrastructure',
  });
  const ranked = deduplicateAndRankItems(
    items,
    new Set(['https://example.com/maharera-pune']),
    new Set([normalizeTitleKey('Pune Metro Line 3 Hinjewadi to Shivajinagar completes trial run')]),
    3
  );
  assert.ok(ranked.length <= 3);
  assert.ok(!ranked.some((r) => r.link === 'https://example.com/maharera-pune'));
  assert.ok(!ranked.some((r) => r.link === 'https://example.com/cricket'));
});

test('validatePointwiseBrief enforces exactly 4 keyPoints and 2-3 realEstateImpact bullets', () => {
  const brief = validatePointwiseBrief(
    {
      title: 'Pune Metro Line 3 Advances Toward Launch',
      summaryHook: 'Trial runs on the 23 km Hinjewadi-Shivajinagar corridor signal faster west Pune commutes.',
      keyPoints: [
        '23 km elevated corridor links Hinjewadi to Shivajinagar.',
        'Trial runs cover major IT and residential nodes.',
        'Stations planned near Baner, Balewadi, and Wakad.',
      ],
      realEstateImpact: [
        'Boosts Grade-A office demand across Baner and Hinjewadi.',
      ],
      microMarkets: ['Hinjewadi', 'Baner', 'Balewadi'],
      category: 'Infrastructure',
    },
    {
      title: 'Fallback Title',
      link: 'https://example.com/a',
      description: 'Fallback snippet',
      pubDate: new Date().toISOString(),
      sourceName: 'TOI',
      defaultCategory: 'Infrastructure',
    }
  );

  assert.equal(brief.keyPoints.length, 4);
  assert.ok(brief.realEstateImpact.length >= 2 && brief.realEstateImpact.length <= 3);
  assert.equal(brief.category, 'Infrastructure');
  assert.ok(slugifyNewsTitle(brief.title).includes('pune-metro-line-3'));
});

test('Nano Banana prompt includes TLC charcoal/gold branding and handles graceful fallback', async () => {
  const prompt = buildNanoBananaPrompt({
    slug: 'pune-metro-line-3',
    title: 'Pune Metro Line 3',
    category: 'Infrastructure',
    microMarkets: ['Hinjewadi', 'Baner'],
  });
  assert.match(prompt, /#0F1115/);
  assert.match(prompt, /#D4AF37/);
  assert.match(prompt, /THE LEASING COMPANY • PUNE/);

  const noKeyResult = await generateAndUploadNanoBananaImage(
    {
      slug: 'test-no-key',
      title: 'Test',
      category: 'Commercial',
      microMarkets: ['Kharadi'],
    },
    { apiKey: '' }
  );
  assert.equal(noKeyResult, null);

  const mockOk = await generateAndUploadNanoBananaImage(
    {
      slug: 'test-ok',
      title: 'Test OK',
      category: 'Commercial',
      microMarkets: ['Kharadi'],
    },
    {
      apiKey: 'fake-key',
      generateFn: async () => ({
        buffer: Buffer.from('fake-webp-bytes'),
        mimeType: 'image/webp',
      }),
      uploadFn: async ({ slug }) => ({
        publicUrl: `https://cdn.example.com/news-media/${slug}.webp`,
        storagePath: `news-media/${slug}.webp`,
      }),
    }
  );
  assert.equal(mockOk?.publicUrl, 'https://cdn.example.com/news-media/test-ok.webp');
  assert.equal(mockOk?.generated, true);
});

test('20261228140000_pune_news_articles.sql exists with RLS and public published SELECT policy', () => {
  const sql = fs.readFileSync(
    path.resolve('supabase/migrations/20261228140000_pune_news_articles.sql'),
    'utf8'
  );
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.tlc_news_articles/);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /status = 'published'/);
});

test('NewsHubScreen renders SSR markup safely and builds NewsArticle JSON-LD + WhatsApp share URL', () => {
  const sample: PublicNewsArticle = {
    slug: 'kharadi-office-leasing-q4',
    title: 'Kharadi Commercial Leasing Hits 2.5 MSF',
    summaryHook: 'Strong GCC absorption drives Grade-A office rents higher in East Pune.',
    keyPoints: [
      '2.5 msf leased across East Pune in Q4.',
      'GCC occupiers accounted for over 60% of demand.',
      'Average Grade-A rentals remained resilient.',
      'New supply pipelines remain tight in Kharadi.',
    ],
    realEstateImpact: [
      'Upward rental pressure on prime Kharadi office towers.',
      'Sustained investor appetite for pre-leased commercial assets.',
    ],
    microMarkets: ['Kharadi', 'Magarpatta'],
    category: 'Commercial',
    coverImageUrl: 'https://cdn.example.com/news-media/kharadi.webp',
    sourceName: 'Economic Times',
    sourceUrl: 'https://example.com/kharadi',
    publishedAt: '2026-12-28T06:00:00.000Z',
  };

  const jsonLd = buildNewsArticleJsonLd(sample);
  assert.equal(jsonLd['@type'], 'NewsArticle');
  assert.match(buildWhatsAppShareUrl(sample), /^https:\/\/wa\.me\/\?text=/);

  const html = renderToStaticMarkup(
    React.createElement(NewsHubScreen, { initialArticles: [sample] })
  );
  assert.match(html, /Pune Real Estate/);
  assert.match(html, /Kharadi Commercial Leasing Hits 2\.5 MSF/);
});
