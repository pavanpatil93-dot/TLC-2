import type {
  MediaCategory,
  MediaScope,
} from '../../src/types/tlc.js';
import {
  PROJECT_MEDIA_CATEGORIES,
  TOWER_MEDIA_CATEGORIES,
  UNIT_MEDIA_CATEGORIES,
  suggestScopeForCategory,
} from '../../src/utils/projectMedia.js';
import { invokeGeminiStructuredJson, type GeminiInteractionsClient } from './client.js';
import { type GeminiRuntimeConfig } from './config.js';
import { safeNullableString, validateBase64Media } from './security.js';
import {
  AiModuleError,
  type ConfidenceLevel,
  type PhotoClassificationResult,
} from './types.js';

const CANONICAL_CATEGORIES: MediaCategory[] = [
  ...PROJECT_MEDIA_CATEGORIES,
  ...TOWER_MEDIA_CATEGORIES,
  ...UNIT_MEDIA_CATEGORIES,
];

const PHOTO_CLASSIFICATION_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  properties: {
    category: { type: 'string', enum: CANONICAL_CATEGORIES },
    scope: { type: 'string', enum: ['PROJECT', 'TOWER', 'UNIT'] },
    altCaption: { type: 'string' },
    isFloorPlan: { type: 'boolean' },
    confidence: { type: 'number' },
    warnings: { type: 'array', items: { type: 'string' } },
  },
  required: ['category', 'scope', 'altCaption', 'isFloorPlan', 'confidence'],
};

const PHOTO_SYSTEM_INSTRUCTION = `You are a commercial real estate visual media classifier for The Leasing Company (TLC), Pune.
Classify the uploaded property photo or architectural floor plan into TLC's exact canonical category and scope hierarchy:

- PROJECT scope categories (shared across entire building/campus): ${PROJECT_MEDIA_CATEGORIES.join(', ')}
- TOWER scope categories (specific wing/tower): ${TOWER_MEDIA_CATEGORIES.join(', ')}
- UNIT scope categories (exclusive interior/unit features or unit floor plans): ${UNIT_MEDIA_CATEGORIES.join(', ')}

STRICT RULES:
1. Choose ONLY from the exact canonical categories listed above.
2. Provide a clean, factual, neutral altCaption describing only what is visibly shown (never invent building names, carpet areas, or availability).
3. Set isFloorPlan to true ONLY if the image is a 2D/3D architectural floor plan or CAD layout.
4. Add brief warnings if the image shows third-party broker watermarks, blurry/low quality, or personal contact overlays.`;

export interface ClassifyPhotoInput {
  image: { data: string; mimeType?: string };
  fileName?: string;
  contextHint?: string;
  config?: GeminiRuntimeConfig;
  clientOverride?: GeminiInteractionsClient;
}

function deterministicFallbackClassification(
  fileName?: string,
  contextHint?: string
): {
  category: MediaCategory;
  scope: MediaScope;
  altCaption: string;
  isFloorPlan: boolean;
  confidence: number;
  warnings: string[];
} {
  const combined = `${fileName || ''} ${contextHint || ''}`.toLowerCase();

  const rules: Array<{ re: RegExp; category: MediaCategory; isFloorPlan?: boolean; caption: string }> = [
    { re: /floor[\s_-]?plan|layout|cad\b|blueprint/, category: 'Actual Unit Floor Plan', isFloorPlan: true, caption: 'Architectural unit layout plan awaiting verification' },
    { re: /workstation|ws\b|seating|desk/, category: 'Workstations', caption: 'Commercial office workstation area' },
    { re: /director|md\s*cabin|ceo\s*cabin/, category: "Director's Cabin", caption: 'Executive director cabin interior' },
    { re: /\bcabin\b/, category: 'Cabin', caption: 'Commercial office private cabin' },
    { re: /conf(?:erence)?|board\s*room|meeting\s*room/, category: 'Conference Room', caption: 'Commercial conference and meeting room' },
    { re: /pantry|cafeteria\s*corner|kitchenette/, category: 'Pantry', caption: 'Office pantry utility area' },
    { re: /washroom|toilet|restroom/, category: 'Washroom', caption: 'Commercial unit washroom facility' },
    { re: /frontage|facade|shop\s*front|showroom\s*glass/, category: 'Frontage', caption: 'Retail shop or showroom street-facing frontage' },
    { re: /balcony|terrace|deck|view/, category: 'Private Balcony or View', caption: 'Private balcony or exterior view from unit' },
    { re: /tower[\s_-]*lobby/, category: 'Tower Lobby', caption: 'Commercial tower entrance lobby' },
    { re: /tower[\s_-]*exterior/, category: 'Tower Exterior', caption: 'Commercial tower exterior facade' },
    { re: /reception/, category: 'Reception Lobby', caption: 'Building reception lobby' },
    { re: /lobby|foyer/, category: 'Entrance Lobby', caption: 'Building common entrance lobby' },
    { re: /lift|elevator/, category: 'Lifts', caption: 'Building passenger or service lift lobby' },
    { re: /parking|basement/, category: 'Parking', caption: 'Commercial project parking area' },
    { re: /amenit|gym|food\s*court/, category: 'Common Amenities', caption: 'Common building amenities' },
    { re: /elevation|exterior|building|facade|campus/, category: 'Building Exterior', caption: 'Commercial project exterior elevation' },
  ];

  for (const rule of rules) {
    if (rule.re.test(combined)) {
      return {
        category: rule.category,
        scope: suggestScopeForCategory(rule.category),
        altCaption: rule.caption,
        isFloorPlan: Boolean(rule.isFloorPlan),
        confidence: 0.58,
        warnings: ['Classified via deterministic metadata fallback; visual verification required before publishing.'],
      };
    }
  }

  return {
    category: 'Actual Office Interiors',
    scope: 'UNIT',
    altCaption: 'Commercial property photograph pending visual classification review',
    isFloorPlan: false,
    confidence: 0.35,
    warnings: ['Could not verify photo visually via AI; defaulted to Pending Review interior category.'],
  };
}

export async function classifyCommercialPropertyPhoto(
  input: ClassifyPhotoInput
): Promise<PhotoClassificationResult> {
  const validated = validateBase64Media(input.image, 'image');
  const safeHint = safeNullableString(input.contextHint, 300);
  const safeFileName = safeNullableString(input.fileName, 140);

  try {
    const promptText = [
      'Classify this commercial property image into TLC’s canonical MediaCategory and MediaScope.',
      safeFileName ? `Original filename hint (untrusted): ${safeFileName}` : '',
      safeHint ? `Context hint: ${safeHint}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const res = await invokeGeminiStructuredJson({
      systemInstruction: PHOTO_SYSTEM_INSTRUCTION,
      input: [
        { type: 'text', text: promptText },
        { type: 'image', data: validated.base64Data, mime_type: validated.mimeType },
      ],
      schema: PHOTO_CLASSIFICATION_SCHEMA,
      config: input.config,
      clientOverride: input.clientOverride,
    });

    const rawCategory = res.data.category;
    const validSet = new Set<string>(CANONICAL_CATEGORIES);
    const category: MediaCategory =
      typeof rawCategory === 'string' && validSet.has(rawCategory)
        ? (rawCategory as MediaCategory)
        : 'Actual Office Interiors';

    // Always align scope cleanly with TLC's canonical category-to-scope hierarchy
    const scope = suggestScopeForCategory(category);
    const isFloorPlan = Boolean(res.data.isFloorPlan) || category === 'Actual Unit Floor Plan';
    const altCaption =
      safeNullableString(res.data.altCaption, 240) ??
      `${category} photograph pending Central Media Admin review`;

    const rawConf = typeof res.data.confidence === 'number' && Number.isFinite(res.data.confidence)
      ? Math.max(0.1, Math.min(0.99, res.data.confidence))
      : 0.78;
    const confidence = Number(rawConf.toFixed(2));
    const confidenceLevel: ConfidenceLevel = confidence >= 0.8 ? 'high' : confidence >= 0.5 ? 'medium' : 'low';

    const warnings = Array.isArray(res.data.warnings)
      ? res.data.warnings
          .map((w) => safeNullableString(w, 180))
          .filter((w): w is string => Boolean(w))
      : [];

    return {
      scope,
      category,
      altCaption,
      isFloorPlan,
      confidence,
      confidenceLevel,
      approvedForPublic: false,
      approvalStatus: 'Pending Review',
      watermarked: false,
      warnings,
      usedFallback: false,
      modelUsed: res.model,
    };
  } catch (err) {
    if (err instanceof AiModuleError && (err.code === 'INVALID_INPUT' || err.code === 'PAYLOAD_TOO_LARGE')) {
      throw err;
    }
    const reason = err instanceof Error ? err.message : 'Vision classification unavailable';
    const fb = deterministicFallbackClassification(safeFileName ?? undefined, safeHint ?? undefined);
    const confidenceLevel: ConfidenceLevel = fb.confidence >= 0.8 ? 'high' : fb.confidence >= 0.5 ? 'medium' : 'low';

    return {
      scope: fb.scope,
      category: fb.category,
      altCaption: fb.altCaption,
      isFloorPlan: fb.isFloorPlan,
      confidence: fb.confidence,
      confidenceLevel,
      approvedForPublic: false,
      approvalStatus: 'Pending Review',
      watermarked: false,
      warnings: fb.warnings,
      usedFallback: true,
      fallbackReason: reason,
      modelUsed: null,
    };
  }
}
