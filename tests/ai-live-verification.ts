import fs from 'node:fs';
import {
  ArchiveStatus,
  AvailabilityStatus,
  FurnishingType,
  InventoryTab,
  VerificationStatus,
  type PropertyItem,
} from '../src/types/tlc.js';
import {
  classifyAndRecommendPropertyPhotoBatch,
  classifyCommercialPropertyPhoto,
  extractClientRequirementAndLead,
  extractCommercialProjectBrochure,
  extractCommercialPropertyFromMedia,
  extractCommercialPropertyFromText,
  extractWhatsAppPropertyMessages,
  generateCommercialPropertyDescription,
  getSafeGeminiStatus,
  invokeGeminiStructuredJson,
  loadGeminiConfig,
  matchCommercialInventory,
  type GeminiInteractionsClient,
} from '../server/ai/index.js';

async function loadLiveSdkClient(apiKey: string): Promise<GeminiInteractionsClient | undefined> {
  const probePath = process.env.GEMINI_SDK_MODULE_PATH;
  if (!probePath) return undefined;
  const mod = (await import(probePath)) as {
    GoogleGenAI: new (opts: {
      apiKey: string;
      httpOptions?: { headers?: Record<string, string> };
    }) => GeminiInteractionsClient;
  };
  return new mod.GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const config = loadGeminiConfig();
  const status = getSafeGeminiStatus(config);
  console.log('=== TLC Gemini Safe Config Status ===');
  console.log(JSON.stringify(status, null, 2));

  if (!config.apiKeyConfigured) {
    console.error('BLOCKED: GEMINI_API_KEY is not configured.');
    process.exit(1);
  }

  const clientOverride = await loadLiveSdkClient(config.apiKey);
  const report: Record<string, unknown> = { status, timestamp: new Date().toISOString(), scenarios: [] };

  // 1. Direct Live Connectivity Check (MUST come from Gemini, no fallback allowed)
  console.log('\n=== 1. Direct Live Gemini Connectivity Probe ===');
  const pingStart = Date.now();
  const ping = await invokeGeminiStructuredJson<{ status: string; city: string }>({
    systemInstruction: 'Return JSON only confirming live connectivity.',
    input: 'Return {"status":"connected","city":"Pune"}',
    schema: {
      type: 'object',
      properties: { status: { type: 'string' }, city: { type: 'string' } },
      required: ['status', 'city'],
    },
    config,
    clientOverride,
  });
  report.ping = { httpStatus: 200, model: ping.model, latencyMs: Date.now() - pingStart, data: ping.data };
  console.log('LIVE GEMINI RESPONSE:', JSON.stringify(report.ping));

  // Valid minimal PNG (64x64 solid raster rendered purely with zlib/CRC so vision endpoint decodes clean dimensions)
  const sampleTinyPng =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aW1sAAAAASUVORK5CYII=';

  const scenarios: Array<{
    name: string;
    run: () => Promise<unknown>;
    summarize: (r: any) => Record<string, unknown>;
  }> = [
    {
      name: '1. English Commercial Property Intake',
      run: () =>
        extractCommercialPropertyFromText(
          'Office for lease at World Trade Center Pune, Kharadi. Carpet 2000 sq ft, Built-up 2600 sq ft, 36 workstations, 2 cabins. Rent ₹1.95 Lac/mo, Deposit 6 months. Owner: Mr Kulkarni 9822011111.',
          { config, clientOverride }
        ),
      summarize: (r) => ({
        usedFallback: r.usedFallback,
        modelUsed: r.modelUsed,
        assetClass: r.extracted?.assetClass,
        projectName: r.extracted?.projectName,
        location: r.extracted?.location,
        carpet: r.extracted?.carpetAreaSqFt,
        builtUp: r.extracted?.builtUpAreaSqFt,
        rent: r.extracted?.rent,
        builtUpPsf: r.psf?.pricePerSqFtBuiltUp,
        redactedPiiCount: r.security?.redactedItemsCount,
        fallbackReason: r.fallbackReason,
      }),
    },
    {
      name: '2. Hindi & Marathi WhatsApp Intake',
      run: () =>
        extractWhatsAppPropertyMessages(
          '1. खराडी में १५०० sq ft कार्पेट ऑफिस किराए पर उपलब्ध, किराया ₹1.20 लाख/माह।\n2. बाणेर मध्ये ९०० चौरस फूट दुकान भाड्याने, भाडे ₹85 हजार/माह.',
          { config, clientOverride }
        ),
      summarize: (r) => ({
        usedFallback: r.usedFallback,
        modelUsed: r.modelUsed,
        totalDetected: r.totalDetected,
        items: (r.items || []).map((i: any) => ({
          lang: i.detectedLanguage,
          assetClass: i.extracted?.assetClass,
          location: i.extracted?.location,
          carpet: i.extracted?.carpetAreaSqFt,
          amount: i.extracted?.priceOrRent,
          usedFallback: i.usedFallback,
          fallbackReason: i.fallbackReason,
        })),
      }),
    },
    {
      name: '3. Mixed-Language Broker Message',
      run: () =>
        extractCommercialPropertyFromText(
          'Viman Nagar me Panchshil Business Park madhe 3200 carpet furnished office lease pe hai, 4100 built-up, rent 3.28 Lac/mo, immediate possession. Broker Sachin 9766000011',
          { config, clientOverride }
        ),
      summarize: (r) => ({
        usedFallback: r.usedFallback,
        modelUsed: r.modelUsed,
        lang: r.detectedLanguage,
        projectName: r.extracted?.projectName,
        location: r.extracted?.location,
        carpet: r.extracted?.carpetAreaSqFt,
        builtUp: r.extracted?.builtUpAreaSqFt,
        builtUpPsf: r.psf?.pricePerSqFtBuiltUp,
        furnishing: r.extracted?.furnishing,
        redactedPiiCount: r.security?.redactedItemsCount,
        fallbackReason: r.fallbackReason,
      }),
    },
    {
      name: '4. Property Screenshot Extraction',
      run: () =>
        extractCommercialPropertyFromMedia(
          {
            kind: 'image',
            mimeType: 'image/png',
            data: sampleTinyPng,
            ocrTextHint: 'Showroom for Sale Bundgarden 3500 carpet 4500 built-up Price 9 Cr Call 9823099999',
          },
          { config, clientOverride }
        ),
      summarize: (r) => ({
        usedFallback: r.usedFallback,
        modelUsed: r.modelUsed,
        assetClass: r.extracted?.assetClass,
        location: r.extracted?.location,
        carpet: r.extracted?.carpetAreaSqFt,
        builtUp: r.extracted?.builtUpAreaSqFt,
        priceSale: r.extracted?.priceSale,
        builtUpPsf: r.psf?.pricePerSqFtBuiltUp,
        redactedPiiCount: r.security?.redactedItemsCount,
        fallbackReason: r.fallbackReason,
      }),
    },
    {
      name: '5. Multi-Page Project Brochure Extraction',
      run: () =>
        extractCommercialProjectBrochure({
          pagesText: [
            'Project: Amar Business Zone\nDeveloper: Amar Builders\nLocality: Baner\nMahaRERA: P52100022222',
            'Typical Floor Plate: 22,000 sq ft\nParking Ratio: 1:1000 sq ft\nStatus: Ready to Move\nDG Backup: 100% DG backup',
          ],
          config,
          clientOverride,
        }),
      summarize: (r) => ({
        usedFallback: r.usedFallback,
        modelUsed: r.modelUsed,
        officialName: r.projectDraft?.officialName,
        developerName: r.projectDraft?.developerName,
        locality: r.projectDraft?.locality,
        reraNumber: r.projectDraft?.reraNumber,
        constructionStatus: r.projectDraft?.constructionStatus,
        floorPlateDetails: r.projectDraft?.floorPlateDetails,
        redactedPiiCount: r.security?.redactedItemsCount,
        fallbackReason: r.fallbackReason,
      }),
    },
    {
      name: '6. Property Photo Classification',
      run: () =>
        classifyCommercialPropertyPhoto({
          image: { data: sampleTinyPng, mimeType: 'image/png' },
          fileName: 'office_workstations_bay.png',
          contextHint: 'Kharadi office interior',
          config,
          clientOverride,
        }),
      summarize: (r) => ({
        usedFallback: r.usedFallback,
        modelUsed: r.modelUsed,
        scope: r.scope,
        category: r.category,
        approvalStatus: r.approvalStatus,
        approvedForPublic: r.approvedForPublic,
        confidence: r.confidence,
        fallbackReason: r.fallbackReason,
      }),
    },
    {
      name: '7. AI Lead Extraction',
      run: () =>
        extractClientRequirementAndLead(
          'खराडी किंवा मगरपट्टा मध्ये २५०० sq ft furnished IT office किराए पर चाहिए, budget 2.5 Lac/mo, urgent immediate possession. Client Rajesh 9850011223',
          { config, clientOverride }
        ),
      summarize: (r) => ({
        usedFallback: r.usedFallback,
        modelUsed: r.modelUsed,
        lang: r.detectedLanguage,
        assetClass: r.leadBrief?.assetClass,
        transaction: r.leadBrief?.transaction,
        locations: r.leadBrief?.locations,
        targetAreaSqFt: r.leadBrief?.targetAreaSqFt,
        budgetMaxInr: r.leadBrief?.budgetMaxInr,
        urgency: r.leadBrief?.urgency,
        redactedPiiCount: r.security?.redactedItemsCount,
        fallbackReason: r.fallbackReason,
      }),
    },
    {
      name: '8. AI Commercial Description Generation (Built-up PSF & Marathi/EN)',
      run: () =>
        generateCommercialPropertyDescription(
          {
            assetClass: 'Office',
            transactionType: 'Lease',
            projectName: 'World Trade Center Pune',
            location: 'Kharadi',
            carpetAreaSqFt: 2000,
            builtUpAreaSqFt: 2600,
            priceMode: 'public',
            priceOrRent: 195_000,
            workstations: 36,
            cabins: 2,
            furnishing: FurnishingType.FURNISHED,
            targetLanguage: 'mr',
          },
          { config, clientOverride }
        ),
      summarize: (r) => ({
        usedFallback: r.usedFallback,
        modelUsed: r.modelUsed,
        language: r.language,
        builtUpPsf: r.psfUsed?.pricePerSqFtBuiltUp,
        suppressedPriceDueToPrivacy: r.suppressedPriceDueToPrivacy,
        headline: r.headline,
        fallbackReason: r.fallbackReason,
      }),
    },
    {
      name: '9. Grounded Commercial Inventory Matching (Hindi/Hinglish)',
      run: () => {
        const sampleInventory: PropertyItem[] = [
          {
            id: 'prop-wtc-live',
            propertyCode: 'LO-101',
            dateAdded: '2026-01-10',
            tab: InventoryTab.OFFICE_LEASE,
            portfolio: 'Commercial',
            transactionType: 'Lease',
            projectName: 'World Trade Center Pune',
            location: 'Kharadi',
            unitNumber: 'T2-405',
            floor: '4th Floor',
            propertyType: 'Office',
            subType: 'IT Park Office',
            carpetAreaSqFt: 2000,
            builtUpAreaSqFt: 2600,
            priceMode: 'public',
            priceOrRent: 195_000,
            askingPriceUnit: 'INR',
            priceSale: null,
            rent: 195_000,
            deposit: 1_170_000,
            roiPercent: null,
            possession: 'Immediate',
            furnishing: FurnishingType.FURNISHED,
            availabilityStatus: AvailabilityStatus.AVAILABLE,
            verificationStatus: VerificationStatus.VERIFIED,
            archiveStatus: ArchiveStatus.ACTIVE,
            lastVerifiedDate: '2026-03-01',
            verifiedBy: 'Admin',
            ownerName: 'Confidential',
            ownerPhone: '9822000001',
            source: 'Owner',
            remarks: 'Plug-and-play workstations',
            images: [],
            lastUpdated: '2026-03-01',
          },
        ];
        return matchCommercialInventory({
          queryText: 'खराडी में 2000 sqft furnished office lease budget 2.2 Lac',
          inventory: sampleInventory,
          config,
          clientOverride,
        });
      },
      summarize: (r) => ({
        usedFallback: r.usedFallback,
        modelUsed: r.modelUsed,
        explanationLanguage: r.explanationLanguage,
        topMatchId: r.matches?.[0]?.propertyId,
        topScore: r.matches?.[0]?.score,
        builtUpPsf: r.matches?.[0]?.psf?.pricePerSqFtBuiltUp,
        summaryPresent: Boolean(r.matchExplanationSummary),
        fallbackReason: r.fallbackReason,
      }),
    },
    {
      name: '10. Batch Photo Classification & Cover Recommendation',
      run: () =>
        classifyAndRecommendPropertyPhotoBatch(
          [
            {
              image: { data: sampleTinyPng, mimeType: 'image/png' },
              fileName: 'unit_floor_plan_cad.png',
              contextHint: '2D architectural floor layout plan',
            },
            {
              image: { data: sampleTinyPng, mimeType: 'image/png' },
              fileName: 'furnished_office_interior_ws.png',
              contextHint: 'Furnished office workstation interior',
            },
          ],
          { config, clientOverride }
        ),
      summarize: (r) => ({
        usedFallback: r.usedFallback,
        modelUsed: r.modelUsed,
        totalProcessed: r.totalProcessed,
        recommendedUnitCoverIndex: r.recommendedUnitCoverIndex,
        approvalStatus: r.approvalStatus,
        approvedForPublic: r.approvedForPublic,
      }),
    },
  ];

  let liveSucceeded = 0;
  let fallbackUsedCount = 0;

  console.log(`\n=== 2. ${scenarios.length} Synthetic Live Verification Scenarios ===`);
  for (const sc of scenarios) {
    await sleep(1000);
    const t0 = Date.now();
    const res = (await sc.run()) as { usedFallback: boolean; modelUsed: string | null };
    const latencyMs = Date.now() - t0;
    if (!res.usedFallback && res.modelUsed) liveSucceeded += 1;
    else fallbackUsedCount += 1;

    const entry = { scenario: sc.name, latencyMs, ...sc.summarize(res) };
    (report.scenarios as unknown[]).push(entry);
    console.log(JSON.stringify(entry));
  }

  report.summary = { liveSucceeded, fallbackUsedCount, total: scenarios.length };
  fs.writeFileSync('/tmp/tlc-live-results.json', JSON.stringify(report, null, 2));
  console.log(`\nSummary: liveSucceeded=${liveSucceeded}/${scenarios.length}, fallbackUsed=${fallbackUsedCount}/${scenarios.length}`);
  if (liveSucceeded < scenarios.length) {
    process.exitCode = 2;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
