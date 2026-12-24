import { formatIndianCurrency } from '../../src/utils/calculations.js';
import { invokeGeminiStructuredJson, type GeminiInteractionsClient } from './client.js';
import { type GeminiRuntimeConfig } from './config.js';
import { calculateBuiltUpPsfSummary, safeNullableString } from './security.js';
import {
  AiModuleError,
  type DescriptionGenerationInput,
  type DescriptionGenerationResult,
} from './types.js';

const DESCRIPTION_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  properties: {
    headline: { type: 'string' },
    summary: { type: 'string' },
    highlights: { type: 'array', items: { type: 'string' } },
    whatsappMessage: { type: 'string' },
    seoMetaDescription: { type: 'string' },
  },
  required: ['headline', 'summary', 'highlights', 'whatsappMessage', 'seoMetaDescription'],
};

const DESCRIPTION_SYSTEM_INSTRUCTION = `You are a senior commercial real estate copywriter for The Leasing Company (TLC), Pune.
Write concise, factual, institutional-grade property marketing copy strictly grounded in the verified attributes provided in JSON.

MANDATORY GUARDRAILS:
1. NEVER invent amenities, Metro distances, tenant names, yields, OC/Fire NOC certifications, or floor counts not present in the verified attributes.
2. Always quote PSF strictly using Built-up Area when built-up PSF is provided; never substitute carpet PSF as built-up PSF.
3. If priceMode is "on-request", NEVER mention any rupee amount, budget, or PSF rate; write "Price on Request".
4. NEVER include phone numbers, email addresses, or owner/broker names.
5. Respect the requested targetLanguage ("en" = English, "hi" = Hindi Devanagari, "mr" = Marathi Devanagari).`;

function buildGroundedPayload(input: DescriptionGenerationInput) {
  const suppressPrice = input.priceMode === 'on-request';
  const publicAmount = !suppressPrice && input.priceOrRent && input.priceOrRent > 0 ? input.priceOrRent : null;
  const psf = calculateBuiltUpPsfSummary(
    publicAmount,
    input.builtUpAreaSqFt ?? null,
    input.carpetAreaSqFt ?? null
  );

  const txLower = (input.transactionType || '').toLowerCase();
  const isLease = txLower.includes('lease') && !txLower.includes('pre');

  const groundedAttributes: Record<string, unknown> = {
    assetClass: safeNullableString(input.assetClass, 80) ?? safeNullableString(input.propertyType, 80) ?? 'Commercial Space',
    transactionType: safeNullableString(input.transactionType, 60) ?? 'Commercial',
    projectName: safeNullableString(input.projectName, 140),
    towerName: safeNullableString(input.towerName, 60),
    location: `${input.location}, Pune`,
    carpetAreaSqFt: input.carpetAreaSqFt && input.carpetAreaSqFt > 0 ? input.carpetAreaSqFt : null,
    builtUpAreaSqFt: input.builtUpAreaSqFt && input.builtUpAreaSqFt > 0 ? input.builtUpAreaSqFt : null,
    priceMode: suppressPrice ? 'on-request' : 'public',
    formattedAmount: suppressPrice
      ? 'Price on Request'
      : publicAmount
        ? formatIndianCurrency(publicAmount, isLease)
        : null,
    builtUpPsfInr: !suppressPrice ? psf.pricePerSqFtBuiltUp : null,
    depositText: !suppressPrice ? safeNullableString(input.depositText, 80) : null,
    roiPercent: !suppressPrice && input.roiPercent && input.roiPercent > 0 ? input.roiPercent : null,
    tenantName: safeNullableString(input.tenantName, 100),
    furnishing: safeNullableString(input.furnishing, 60),
    possession: safeNullableString(input.possession, 80),
    floor: safeNullableString(input.floor, 60),
    buildingGrade: safeNullableString(input.buildingGrade, 40),
    workstations: input.workstations ?? null,
    cabins: input.cabins ?? null,
    conferenceRooms: input.conferenceRooms ?? null,
    parking: safeNullableString(input.parking, 80),
    frontageFt: input.frontageFt ?? null,
    ceilingHeightFt: input.ceilingHeightFt ?? null,
    powerLoadKw: input.powerLoadKw ?? null,
  };

  const usedKeys = Object.entries(groundedAttributes)
    .filter(([, val]) => val !== null && val !== undefined && val !== '')
    .map(([k]) => k);

  return { groundedAttributes, usedKeys, psf, suppressPrice, isLease, publicAmount };
}

function deterministicDescriptionFallback(
  input: DescriptionGenerationInput,
  language: 'en' | 'hi' | 'mr',
  grounded: ReturnType<typeof buildGroundedPayload>
): Omit<DescriptionGenerationResult, 'usedFallback' | 'fallbackReason' | 'modelUsed' | 'requiresHumanReview'> {
  const { groundedAttributes: g, usedKeys, psf, suppressPrice, isLease, publicAmount } = grounded;
  const asset = String(g.assetClass);
  const loc = input.location;
  const project = g.projectName ? String(g.projectName) : null;
  const carpetStr = g.carpetAreaSqFt ? `${Number(g.carpetAreaSqFt).toLocaleString('en-IN')} sq.ft carpet` : null;
  const builtStr = g.builtUpAreaSqFt ? `${Number(g.builtUpAreaSqFt).toLocaleString('en-IN')} sq.ft built-up` : null;
  const priceStr = suppressPrice
    ? 'Price on Request'
    : publicAmount
      ? `${formatIndianCurrency(publicAmount, isLease)}${psf.pricePerSqFtBuiltUp ? ` (₹${Math.round(psf.pricePerSqFtBuiltUp).toLocaleString('en-IN')}/sq.ft built-up)` : ''}`
      : 'Commercial terms available on enquiry';

  const highlights: string[] = [];
  if (carpetStr || builtStr) highlights.push([carpetStr, builtStr].filter(Boolean).join(' · '));
  if (g.furnishing) highlights.push(`Condition: ${g.furnishing}`);
  if (g.workstations || g.cabins) {
    highlights.push(
      [g.workstations ? `${g.workstations} workstations` : null, g.cabins ? `${g.cabins} cabins` : null]
        .filter(Boolean)
        .join(', ')
    );
  }
  if (g.frontageFt) highlights.push(`Frontage: ${g.frontageFt} ft`);
  if (g.ceilingHeightFt) highlights.push(`Clear height: ${g.ceilingHeightFt} ft`);
  if (g.parking) highlights.push(`Parking: ${g.parking}`);
  if (g.possession) highlights.push(`Possession: ${g.possession}`);
  if (!suppressPrice && g.roiPercent) highlights.push(`Gross Yield: ${g.roiPercent}%`);

  if (language === 'hi') {
    const headline = `${loc}, पुणे में ${project ? `${project} में ` : ''}${asset} (${g.transactionType})`;
    const summary = `${loc}, पुणे${project ? ` स्थित ${project}` : ''} में ${asset} उपलब्ध है। ${[carpetStr, builtStr].filter(Boolean).join(' / ')}${g.furnishing ? `, ${g.furnishing}` : ''}। ${suppressPrice ? 'किराया/मूल्य अनुरोध पर।' : priceStr}।`;
    const whatsappMessage = `*${headline}*\n${highlights.map((h) => `• ${h}`).join('\n')}\n${suppressPrice ? '• मूल्य: अनुरोध पर (Price on Request)' : `• मूल्य/किराया: ${priceStr}`}\nअधिक जानकारी और साइट विज़िट के लिए The Leasing Company से संपर्क करें।`;
    return {
      headline,
      summary,
      highlights,
      whatsappMessage,
      seoMetaDescription: summary.slice(0, 155),
      language,
      groundedAttributesUsed: usedKeys,
      suppressedPriceDueToPrivacy: suppressPrice,
      psfUsed: psf,
    };
  }

  if (language === 'mr') {
    const headline = `${loc}, पुणे येथे ${project ? `${project} मध्ये ` : ''}${asset} (${g.transactionType})`;
    const summary = `${loc}, पुणे${project ? ` येथील ${project}` : ''} मध्ये व्यावसायिक ${asset} उपलब्ध आहे. ${[carpetStr, builtStr].filter(Boolean).join(' / ')}${g.furnishing ? `, ${g.furnishing}` : ''}. ${suppressPrice ? 'किंमत/भाडे विनंतीवरून.' : priceStr}.`;
    const whatsappMessage = `*${headline}*\n${highlights.map((h) => `• ${h}`).join('\n')}\n${suppressPrice ? '• किंमत: विनंतीवरून (Price on Request)' : `• दर: ${priceStr}`}\nअधिक माहितीसाठी व साइट व्हिजिटसाठी The Leasing Company शी संपर्क साधा.`;
    return {
      headline,
      summary,
      highlights,
      whatsappMessage,
      seoMetaDescription: summary.slice(0, 155),
      language,
      groundedAttributesUsed: usedKeys,
      suppressedPriceDueToPrivacy: suppressPrice,
      psfUsed: psf,
    };
  }

  const headline = `${asset} for ${g.transactionType}${project ? ` at ${project}` : ''} in ${loc}, Pune`;
  const summary = `${asset} available for ${String(g.transactionType).toLowerCase()}${project ? ` in ${project}` : ''}, ${loc}, Pune. ${
    [carpetStr, builtStr].filter(Boolean).join(' / ') || 'Commercial specification details verified'
  }${g.furnishing ? `, offered in ${g.furnishing} condition` : ''}${g.possession ? ` (${g.possession})` : ''}. ${priceStr}.`;

  const whatsappMessage = [
    `*${headline}*`,
    ...highlights.map((h) => `• ${h}`),
    `• Commercials: ${priceStr}`,
    'Contact The Leasing Company (TLC) for verified inspection & deal terms.',
  ].join('\n');

  return {
    headline,
    summary,
    highlights,
    whatsappMessage,
    seoMetaDescription: summary.slice(0, 158),
    language,
    groundedAttributesUsed: usedKeys,
    suppressedPriceDueToPrivacy: suppressPrice,
    psfUsed: psf,
  };
}

function scrubDisallowedCopy(text: string, suppressPrice: boolean): string {
  let out = text
    .replace(
      /(?<![A-Za-z0-9])(?:\+?91[\s.-]?)?(?:\(?0\d{2,4}\)?[\s.-]?)?(?:[6-9]\d{4}[\s.-]?\d{5}|[6-9]\d{2}[\s.-]?\d{3}[\s.-]?\d{4}|0\d{2,3}[\s.-]?\d{6,8})(?![A-Za-z0-9])/g,
      (match) => {
        const digits = match.replace(/\D/g, '');
        return digits.length >= 10 && digits.length <= 13 ? '[CONTACT_TLC]' : match;
      }
    )
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[CONTACT_TLC]');

  if (suppressPrice) {
    out = out.replace(
      /(?:₹|rs\.?|inr)\s*[\d,.]+\s*(?:cr|crore|crores|lac|lacs|lakh|lakhs|k|लाख|करोड़|कोटी|\/mo|per\s*month|\/sq\.?\s*ft\.?)?/gi,
      'Price on Request'
    );
  }
  return out;
}

export async function generateCommercialPropertyDescription(
  input: DescriptionGenerationInput,
  options?: { config?: GeminiRuntimeConfig; clientOverride?: GeminiInteractionsClient }
): Promise<DescriptionGenerationResult> {
  if (!input || !safeNullableString(input.location, 120)) {
    throw new AiModuleError('INVALID_INPUT', 'Verified property location is required to generate description.', 400, false);
  }

  const language: 'en' | 'hi' | 'mr' =
    input.targetLanguage === 'hi' || input.targetLanguage === 'mr' ? input.targetLanguage : 'en';

  const grounded = buildGroundedPayload(input);

  try {
    const prompt = `Generate commercial real estate copy in language "${language}" (tone: "${input.tone || 'executive'}") strictly from these verified attributes:\n${JSON.stringify(grounded.groundedAttributes, null, 2)}`;

    const res = await invokeGeminiStructuredJson({
      systemInstruction: DESCRIPTION_SYSTEM_INSTRUCTION,
      input: prompt,
      schema: DESCRIPTION_SCHEMA,
      config: options?.config,
      clientOverride: options?.clientOverride,
    });

    const headline = scrubDisallowedCopy(
      safeNullableString(res.data.headline, 180) ??
        `${grounded.groundedAttributes.assetClass} in ${input.location}, Pune`,
      grounded.suppressPrice
    );
    const summary = scrubDisallowedCopy(
      safeNullableString(res.data.summary, 1200) ??
        deterministicDescriptionFallback(input, language, grounded).summary,
      grounded.suppressPrice
    );
    const whatsappMessage = scrubDisallowedCopy(
      safeNullableString(res.data.whatsappMessage, 1500) ??
        deterministicDescriptionFallback(input, language, grounded).whatsappMessage,
      grounded.suppressPrice
    );
    const seoMetaDescription = scrubDisallowedCopy(
      safeNullableString(res.data.seoMetaDescription, 170) ?? summary.slice(0, 158),
      grounded.suppressPrice
    );
    const highlights = Array.isArray(res.data.highlights)
      ? res.data.highlights
          .map((h) => safeNullableString(h, 160))
          .filter((h): h is string => Boolean(h))
          .map((h) => scrubDisallowedCopy(h, grounded.suppressPrice))
      : deterministicDescriptionFallback(input, language, grounded).highlights;

    return {
      headline,
      summary,
      highlights,
      whatsappMessage,
      seoMetaDescription,
      language,
      groundedAttributesUsed: grounded.usedKeys,
      suppressedPriceDueToPrivacy: grounded.suppressPrice,
      psfUsed: grounded.psf,
      requiresHumanReview: true,
      usedFallback: false,
      modelUsed: res.model,
    };
  } catch (err) {
    if (err instanceof AiModuleError && err.code === 'INVALID_INPUT') {
      throw err;
    }
    const reason = err instanceof Error ? err.message : 'Description generation fallback used';
    const fb = deterministicDescriptionFallback(input, language, grounded);
    return {
      ...fb,
      requiresHumanReview: true,
      usedFallback: true,
      fallbackReason: reason,
      modelUsed: null,
    };
  }
}
