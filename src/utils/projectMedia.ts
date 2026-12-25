import {
  DirectoryProject,
  MediaCategory,
  MediaScope,
  ProjectMediaCategory,
  PropertyItem,
  PropertyMediaItem,
  TowerMediaCategory,
  UnitMediaCategory,
} from '../types/tlc.js';

export const PROJECT_MEDIA_CATEGORIES: ProjectMediaCategory[] = [
  'Building Elevation',
  'Building Exterior',
  'Entrance Lobby',
  'Reception Lobby',
  'Common Entrance',
  'Lifts',
  'Common Areas',
  'Common Amenities',
  'Parking',
  'Elevation',
  'Common Campus Areas',
];

export const TOWER_MEDIA_CATEGORIES: TowerMediaCategory[] = [
  'Tower Exterior',
  'Tower Entrance',
  'Tower Lobby',
  'Common Floor Lobby',
  'Tower-Specific Amenities',
];

export const UNIT_MEDIA_CATEGORIES: UnitMediaCategory[] = [
  'Office Floor',
  'Actual Office Interiors',
  'Workstations',
  'Cabin',
  "Director's Cabin",
  'Conference Room',
  'Pantry',
  'Washroom',
  'Private Washroom',
  'Frontage',
  'Balcony',
  'Private Balcony or View',
  'Actual Unit Floor Plan',
];

export const ALL_CANONICAL_MEDIA_CATEGORIES: {
  scope: MediaScope;
  scopeLabel: string;
  categories: MediaCategory[];
}[] = [
  {
    scope: 'PROJECT',
    scopeLabel: 'Project-Level (Shared Across All Listings in Project)',
    categories: PROJECT_MEDIA_CATEGORIES,
  },
  {
    scope: 'TOWER',
    scopeLabel: 'Tower-Level (Shared Across Matching Tower Listings)',
    categories: TOWER_MEDIA_CATEGORIES,
  },
  {
    scope: 'UNIT',
    scopeLabel: 'Individual Property (Exclusive to This Unit Only)',
    categories: UNIT_MEDIA_CATEGORIES,
  },
];

const FLOOR_PLAN_HINT_RE =
  /\b(floor[\s_-]?plan|floorplan|layout|blueprint|cad|schematic|master[\s_-]?plan|2d[\s_-]?plan|3d[\s_-]?plan|typical[\s_-]?floor)\b/i;

const EXTERIOR_OR_BROCHURE_HINT_RE =
  /\b(exterior|elevation|facade|building|tower|campus|brochure|presentation|pitch|deck|cover|front[\s_-]?view|aerial|street[\s_-]?view|night[\s_-]?view|render|lobby|entrance|wikimedia|commons)\b|\.pdf\b/i;

/**
 * Normalizes display category labels so exterior, building, and brochure-cover images
 * are never mislabeled as "Floor Plan" or "Actual Unit Floor Plan".
 */
export function normalizeMediaDisplayCategory(item: {
  category: MediaCategory;
  scope?: MediaScope;
  caption?: string;
  fileName?: string;
  url?: string;
  id?: string;
  isCover?: boolean;
  isProjectCover?: boolean;
}): MediaCategory {
  const rawCategory = item.category;
  const isProjectOrTower =
    item.scope === 'PROJECT' || item.scope === 'TOWER' || item.isProjectCover === true;

  if (rawCategory === 'Exterior' || rawCategory === 'Building') {
    return item.scope === 'TOWER' ? 'Tower Exterior' : 'Building Exterior';
  }
  if (rawCategory === 'Cover') {
    return isProjectOrTower ? 'Building Exterior' : 'Actual Office Interiors';
  }
  if (rawCategory === 'Interior') {
    return 'Actual Office Interiors';
  }
  if (rawCategory === 'Amenities') {
    return item.scope === 'TOWER' ? 'Tower-Specific Amenities' : 'Common Amenities';
  }

  if (rawCategory === 'Floor Plan' || rawCategory === 'Actual Unit Floor Plan') {
    const hintSource = [item.caption, item.fileName, item.id, item.url?.startsWith('data:') ? '' : item.url]
      .filter(Boolean)
      .join(' ');
    const hasExplicitFloorPlanHint = FLOOR_PLAN_HINT_RE.test(hintSource);
    const hasExteriorOrBrochureHint =
      EXTERIOR_OR_BROCHURE_HINT_RE.test(hintSource) || /-pdf$/i.test(String(item.id || ''));

    if (!hasExplicitFloorPlanHint && (isProjectOrTower || hasExteriorOrBrochureHint)) {
      return item.scope === 'TOWER' ? 'Tower Exterior' : 'Building Exterior';
    }
    if (isProjectOrTower && rawCategory === 'Actual Unit Floor Plan') {
      return hasExplicitFloorPlanHint ? 'Floor Plan' : 'Building Exterior';
    }
  }

  return rawCategory;
}

/**
 * Automatically determines the recommended MediaScope when a user picks a photo category.
 * - Building Exterior -> PROJECT
 * - Tower Lobby -> TOWER
 * - Actual Office Interiors -> UNIT
 */
export function suggestScopeForCategory(category: MediaCategory): MediaScope {
  if ((PROJECT_MEDIA_CATEGORIES as readonly string[]).includes(category)) {
    return 'PROJECT';
  }
  if ((TOWER_MEDIA_CATEGORIES as readonly string[]).includes(category)) {
    return 'TOWER';
  }
  if ((UNIT_MEDIA_CATEGORIES as readonly string[]).includes(category)) {
    return 'UNIT';
  }
  // Legacy fallback mapping
  if (category === 'Exterior' || category === 'Building' || category === 'Amenities') {
    return 'PROJECT';
  }
  return 'UNIT';
}

export function normalizeProjectKey(name?: string | null): string {
  if (!name) return '';
  const clean = name
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (
    clean.includes('world trade center') ||
    clean.includes('world trade centre') ||
    clean.includes('wtc')
  ) {
    return 'world trade center pune';
  }
  if (clean.includes('eon free zone') && (clean.includes('phase 2') || clean.includes('phase ii'))) {
    return 'eon free zone phase 2';
  }
  if (clean.includes('eon free zone') || clean.includes('eon it park')) {
    return 'eon free zone phase 1';
  }
  if (clean.includes('gera imperium alpha')) {
    return 'gera imperium alpha';
  }
  if (clean.includes('gera imperium gateway')) {
    return 'gera imperium gateway';
  }
  if (clean.includes('platinum tower')) {
    return 'the platinum towers';
  }
  if (clean.includes('gsv vertica')) {
    return 'gsv vertica';
  }
  if (clean.includes('city vista') || clean.includes('downtown city vista')) {
    return 'kolte patil downtown city vista';
  }
  if (clean.includes('panchshil tower')) {
    return 'panchshil towers';
  }
  return clean;
}

export function extractTowerFromUnitOrProperty(property: Pick<PropertyItem, 'towerName' | 'unitNumber' | 'projectName'>): string {
  if (property.towerName && property.towerName.trim()) {
    return property.towerName.trim();
  }
  const unit = (property.unitNumber || '').trim();
  // Detect patterns like "T1-402", "T.2-103", "T.1-208", "Tower 3 - 501", "A-302", "B Wing"
  const towerMatch =
    unit.match(/^(?:tower|twr|t)[\s.-]*([0-9a-z]+)/i) ||
    unit.match(/^([a-d])[\s.-]+(?=[0-9]{2,4})/i);
  if (towerMatch && towerMatch[1]) {
    return `Tower ${towerMatch[1].toUpperCase()}`;
  }
  return '';
}

function normalizeCpProjectCode(id?: string | null): string | null {
  const raw = String(id ?? '').trim().toLowerCase();
  const match = raw.match(/^(?:prj-)?(cp-\d+)$/);
  return match ? match[1] : null;
}

function canonicalProjectLocationKey(raw?: string | null): string {
  const clean = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return '';
  if (clean === 'hinjawadi') return 'hinjewadi';
  if (clean === 'yerwada') return 'yerawada';
  if (clean === 'koreagaon park' || clean === 'kp') return 'koregaon park';
  if (clean === 'vimannagar') return 'viman nagar';
  if (clean === 'kalyaninagar') return 'kalyani nagar';
  if (clean === 'pimpri' || clean === 'chinchwad' || clean === 'pimpri chinchwad') return 'pcmc';
  if (clean === 'sb road' || clean === 'senapati bapat') return 'senapati bapat road';
  return clean;
}

function projectNameMatchesCandidate(
  propertyName: string | undefined,
  project: Pick<DirectoryProject, 'officialName' | 'alternateName'>
): boolean {
  const literalProp = (propertyName || '').trim().toLowerCase();
  const literalProj = (project.officialName || '').trim().toLowerCase();
  const literalAlt = (project.alternateName || '').trim().toLowerCase();
  if (!literalProp) return false;
  if (literalProp === literalProj || (literalAlt && literalProp === literalAlt)) return true;
  const keyProp = normalizeProjectKey(propertyName);
  const keyProj = normalizeProjectKey(project.officialName);
  const keyAlt = normalizeProjectKey(project.alternateName);
  return Boolean(keyProp && ((keyProj && keyProp === keyProj) || (keyAlt && keyProp === keyAlt)));
}

/**
 * Exact CP-XXXX <-> prj-cp-XXXX matching guardrail:
 * Only links when canonical CP project ID, project name, locality/location, AND Commercial division all match.
 */
export function isExactCpProjectMatch(
  property: Pick<PropertyItem, 'projectId' | 'projectName'> & Partial<Pick<PropertyItem, 'portfolio' | 'location'>>,
  project: DirectoryProject
): boolean {
  const propCp = normalizeCpProjectCode(property.projectId);
  const projCp = normalizeCpProjectCode(project.id);
  if (!propCp || !projCp || propCp !== projCp) return false;
  if (project.division !== 'Commercial') return false;
  if (property.portfolio && property.portfolio !== 'Commercial') return false;
  if (!projectNameMatchesCandidate(property.projectName, project)) return false;
  const propLoc = canonicalProjectLocationKey(property.location);
  const projLoc = canonicalProjectLocationKey(project.locality);
  if (!propLoc || !projLoc) return false;
  return propLoc === projLoc;
}

export function matchProjectForProperty(
  property: Pick<PropertyItem, 'projectId' | 'projectName'> & Partial<Pick<PropertyItem, 'portfolio' | 'location'>>,
  projects: DirectoryProject[]
): DirectoryProject | null {
  const propCp = normalizeCpProjectCode(property.projectId);
  if (propCp) {
    const exactCp = projects.find((p) => isExactCpProjectMatch(property, p));
    if (exactCp) return exactCp;
    // Explicit CP-XXXX identity must never silently fall back to a contradictory CP project.
    return null;
  }

  // Exact non-CP ID check first when explicit projectId is present
  const key = normalizeProjectKey(property.projectName);
  const propLoc = canonicalProjectLocationKey(property.location);
  const byId = property.projectId && projects.find(p => p.id === property.projectId);
  if (property.projectId) {
    if (!byId) return null;
    const divisionOk = !property.portfolio || byId.division === property.portfolio;
    const nameOk = !key || projectNameMatchesCandidate(property.projectName, byId);
    const projLoc = canonicalProjectLocationKey(byId.locality);
    const locOk = !propLoc || !projLoc || propLoc === projLoc;
    if (divisionOk && nameOk && locOk) return byId;
    return null;
  }

  // Prefer literal building and tower names before legacy alias normalization.
  const literal = property.projectName?.trim().toLowerCase();
  const literalMatches = literal ? projects.filter(p => p.officialName?.trim().toLowerCase() === literal) : [];
  if (literalMatches.length) {
    const divisionFiltered = property.portfolio
      ? literalMatches.filter(p => p.division === property.portfolio)
      : literalMatches;
    const locFiltered = propLoc
      ? divisionFiltered.filter(p => !canonicalProjectLocationKey(p.locality) || canonicalProjectLocationKey(p.locality) === propLoc)
      : divisionFiltered;
    if (locFiltered.length === 1) return locFiltered[0];
    return locFiltered.find(p => p.id === property.projectId) ?? null;
  }

  if (!key) return null;
  const exact = projects.filter(p =>
    normalizeProjectKey(p.officialName) === key &&
    (!property.portfolio || p.division === property.portfolio) &&
    (!propLoc || !canonicalProjectLocationKey(p.locality) || canonicalProjectLocationKey(p.locality) === propLoc)
  );
  if (exact.length) return exact.length === 1 ? exact[0] : null;
  const aliases = projects.filter(p =>
    normalizeProjectKey(p.alternateName) === key &&
    (!property.portfolio || p.division === property.portfolio) &&
    (!propLoc || !canonicalProjectLocationKey(p.locality) || canonicalProjectLocationKey(p.locality) === propLoc)
  );
  return aliases.length === 1 ? aliases[0] : null;
}

export function doesPropertyLinkToProject(
  property: Pick<PropertyItem, 'projectId' | 'projectName'> & Partial<Pick<PropertyItem, 'portfolio' | 'location'>>,
  project: DirectoryProject,
  allCommercialProjects: readonly DirectoryProject[] = []
): boolean {
  if (property.projectId) {
    if (normalizeCpProjectCode(property.projectId) || normalizeCpProjectCode(project.id)) {
      return isExactCpProjectMatch(property, project);
    }
    return property.projectId === project.id;
  }
  const matched = matchProjectForProperty(property, allCommercialProjects as DirectoryProject[]);
  if (matched) return matched.id === project.id;
  return false;
}

export function isMediaApproved(item: PropertyMediaItem): boolean {
  return item.approvedForPublic === true && item.approvalStatus === 'Approved';
}

export interface ResolvedDisplayPhoto {
  id: string;
  url: string;
  category: MediaCategory;
  caption?: string;
  scope: MediaScope;
  isInherited: boolean;
  inheritedBadgeText: string | null;
  sourceLabel: string;
  towerName?: string;
  projectName?: string;
  displayOrder?: number;
  isProjectCover?: boolean;
}

export interface ResolvedPropertyMediaResult {
  coverPhoto: ResolvedDisplayPhoto | null;
  whatsappThumbnail: ResolvedDisplayPhoto | null;
  actualUnitPhotos: ResolvedDisplayPhoto[];
  projectBuildingPhotos: ResolvedDisplayPhoto[];
  gallery: ResolvedDisplayPhoto[];
  hasActualUnitPhotos: boolean;
  hasInheritedPhotos: boolean;
}

/**
 * Resolves the approved media for an individual property strictly following Section 6 Priority:
 * 1. Actual property cover photograph (UNIT scope, isCover or first UNIT photo)
 * 2. Actual property gallery (UNIT scope, exclusive to this property)
 * 3. Matching tower photographs (TOWER scope, matching canonical project + tower)
 * 4. Common project photographs (PROJECT scope, matching canonical project)
 * 5. Neutral image-unavailable placeholder (coverPhoto = null when 1-4 are empty)
 *
 * Inherited images (3 & 4) are clearly labeled:
 * "Project Photograph — Not Actual Unit"
 */
export function resolvePropertyMedia(
  property: PropertyItem,
  centralMediaLibrary: PropertyMediaItem[],
  projects: DirectoryProject[],
  includePendingForStaff = false
): ResolvedPropertyMediaResult {
  const matchedProject = matchProjectForProperty(property, projects);
  const projectKey = normalizeProjectKey(matchedProject?.officialName || property.projectName);
  const propTower = extractTowerFromUnitOrProperty(property).toLowerCase();

  // Gather this property's own unit-level media items
  const ownMediaItems: PropertyMediaItem[] =
    property.mediaItems && property.mediaItems.length > 0
      ? property.mediaItems
      : (includePendingForStaff ? property.images || [] : []).map((url, idx) => ({
          id: `${property.id}-img-${idx}`,
          url,
          category: idx === 0 ? 'Actual Office Interiors' : 'Workstations',
          scope: 'UNIT' as MediaScope,
          propertyId: property.id,
          propertyCode: property.propertyCode,
          isCover: idx === 0,
          approvedForPublic: true,
          approvalStatus: 'Approved',
          watermarked: true,
          addedAt: property.lastUpdated,
        }));

  const cardUploads = centralMediaLibrary.filter(m => m.scope === 'UNIT' && !!property.id && m.propertyId === property.id && (!m.propertyCode || m.propertyCode === property.propertyCode) && !ownMediaItems.some(i => i.url === m.url));
  const eligibleOwnUnit = [...ownMediaItems, ...cardUploads].filter((m) => {
    const okApproval = includePendingForStaff || isMediaApproved(m);
    if (!okApproval) return false;
    if (!includePendingForStaff && ((!m.propertyId && !m.propertyCode) ||
      (m.propertyId && m.propertyId!==property.id) || (m.propertyCode && m.propertyCode!==property.propertyCode) ||
      (m.projectId && m.projectId!==(property.projectId || matchedProject?.id)))) return false;
    const effectiveScope = m.scope || suggestScopeForCategory(m.category);
    return effectiveScope === 'UNIT';
  });

  // Sort own unit photos so cover comes first, then displayOrder
  const sortedUnitPhotos: ResolvedDisplayPhoto[] = [...eligibleOwnUnit]
    .sort((a, b) => {
      const coverDiff = (b.isCover ? 1 : 0) - (a.isCover ? 1 : 0);
      if (coverDiff !== 0) return coverDiff;
      return (a.displayOrder ?? 999) - (b.displayOrder ?? 999);
    })
    .map((m) => {
      const normalizedCategory = normalizeMediaDisplayCategory(m);
      return {
        id: m.id,
        url: m.url,
        category: normalizedCategory,
        caption: m.caption,
        scope: 'UNIT' as MediaScope,
        isInherited: false,
        inheritedBadgeText: null,
        sourceLabel: `Actual Unit (${property.propertyCode})`,
        displayOrder: m.displayOrder,
      };
    });

  // Gather approved Tower-level photos for this project + tower
  const towerPhotos: ResolvedDisplayPhoto[] = [];
  // Gather approved Project-level photos for this canonical project
  const projectPhotos: ResolvedDisplayPhoto[] = [];

  if (projectKey) {
    const seenUrls = new Set<string>(sortedUnitPhotos.map((u) => u.url));

    // Listing uploads can carry their own project/tower photos without a central copy.
    const attached = ownMediaItems.filter(m => m.scope === 'PROJECT' || m.scope === 'TOWER');
    for (const m of [...attached, ...centralMediaLibrary]) {
      if (!(includePendingForStaff || isMediaApproved(m))) continue;
      if (seenUrls.has(m.url)) continue;

      const itemProjectKey = normalizeProjectKey(m.projectName);
      const sameProject = attached.includes(m)
        ? (!m.projectId || !property.projectId || m.projectId === property.projectId) &&
          (!m.projectName || normalizeProjectKey(m.projectName) === normalizeProjectKey(property.projectName) ||
            (!!m.projectId && m.projectId === property.projectId))
        : m.projectId && matchedProject
        ? m.projectId === matchedProject.id
        : itemProjectKey === projectKey && (!m.projectId || projects.length === 0);

      if (!sameProject) continue;
      if (!includePendingForStaff && (!m.projectId || m.projectId!==(property.projectId || matchedProject?.id) ||
        (m.propertyId && m.propertyId!==property.id) || (m.propertyCode && m.propertyCode!==property.propertyCode))) continue;

      const scope = m.scope || suggestScopeForCategory(m.category);
      if (scope === 'TOWER') {
        const itemTower = (m.towerName || '').trim().toLowerCase();
        if (propTower && itemTower && itemTower === propTower) {
          seenUrls.add(m.url);
          const normalizedCategory = normalizeMediaDisplayCategory({ ...m, scope: 'TOWER' });
          towerPhotos.push({
            id: m.id,
            url: m.url,
            category: normalizedCategory,
            caption: m.caption,
            scope: 'TOWER',
            isInherited: true,
            inheritedBadgeText: m.caption?.includes("Artist's impression")
            ? "Artist's impression"
            : 'Project Photograph — Not Actual Unit',
            sourceLabel: `${m.projectName || property.projectName} · ${m.towerName}`,
            towerName: m.towerName,
            projectName: m.projectName || property.projectName,
            displayOrder: m.displayOrder,
            isProjectCover: m.isProjectCover,
          });
        }
      } else if (scope === 'PROJECT') {
        seenUrls.add(m.url);
        const normalizedCategory = normalizeMediaDisplayCategory({ ...m, scope: 'PROJECT' });
        projectPhotos.push({
          id: m.id,
          url: m.url,
          category: normalizedCategory,
          caption: m.caption,
          scope: 'PROJECT',
          isInherited: true,
          inheritedBadgeText: m.caption?.includes("Artist's impression")
            ? "Artist's impression"
            : 'Project Photograph — Not Actual Unit',
          sourceLabel: `${m.projectName || property.projectName} (${normalizedCategory})`,
          projectName: m.projectName || property.projectName,
          displayOrder: m.displayOrder,
          isProjectCover: m.isProjectCover,
        });
      }
    }
  }

  // Sort common project photos by cover flag first, then explicit admin displayOrder
  projectPhotos.sort((a, b) => {
    const coverDiff = (b.isProjectCover ? 1 : 0) - (a.isProjectCover ? 1 : 0);
    if (coverDiff !== 0) return coverDiff;
    return (a.displayOrder ?? 999) - (b.displayOrder ?? 999);
  });
  towerPhotos.sort((a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999));

  const projectBuildingPhotos: ResolvedDisplayPhoto[] = [...towerPhotos, ...projectPhotos];
  const gallery: ResolvedDisplayPhoto[] = [...sortedUnitPhotos, ...projectBuildingPhotos];

  const coverPhoto = gallery[0] ?? null;
  // WhatsApp Thumbnail priority: Actual Property Cover/Photo -> Approved Project/Tower Photo -> null
  const whatsappThumbnail = sortedUnitPhotos[0] ?? projectPhotos[0] ?? towerPhotos[0] ?? null;

  return {
    coverPhoto,
    whatsappThumbnail,
    actualUnitPhotos: sortedUnitPhotos,
    projectBuildingPhotos,
    gallery,
    hasActualUnitPhotos: sortedUnitPhotos.length > 0,
    hasInheritedPhotos: projectBuildingPhotos.length > 0,
  };
}

/**
 * Resolves all approved Project-level and Tower-level photographs for a DirectoryProject page.
 */
export function resolveProjectPageMedia(
  project: DirectoryProject,
  centralMediaLibrary: PropertyMediaItem[],
  includePendingForStaff = false
): {
  coverPhoto: PropertyMediaItem | null;
  projectGallery: PropertyMediaItem[];
  towerGalleries: Record<string, PropertyMediaItem[]>;
} {
  const projectKey = normalizeProjectKey(project.officialName);
  const altKey = normalizeProjectKey(project.alternateName);

  const projectGallery: PropertyMediaItem[] = [];
  const towerGalleries: Record<string, PropertyMediaItem[]> = {};
  const seenUrls = new Set<string>();

  for (const m of centralMediaLibrary) {
    if (!(includePendingForStaff || isMediaApproved(m))) continue;
    const scope = m.scope || suggestScopeForCategory(m.category);
    // Never leak UNIT-scoped photographs onto a public project gallery
    if (scope === 'UNIT' || (scope === 'TOWER' && !m.towerName?.trim())) continue;
    if (!m.url?.trim()) continue;

    const itemKey = normalizeProjectKey(m.projectName);
    const matchesProject = m.projectId
      ? m.projectId === project.id
      : !!itemKey && (itemKey === projectKey || itemKey === altKey);

    if (!matchesProject) continue;
    if(!includePendingForStaff && (m.projectId!==project.id || m.propertyId || m.propertyCode)) continue;
    if (seenUrls.has(m.url)) continue;
    seenUrls.add(m.url);

    const normalizedItem: PropertyMediaItem = {
      ...m,
      category: normalizeMediaDisplayCategory({ ...m, scope }),
    };

    if (scope === 'TOWER' && m.towerName) {
      const tName = m.towerName.trim();
      if (!towerGalleries[tName]) towerGalleries[tName] = [];
      towerGalleries[tName].push(normalizedItem);
    } else {
      projectGallery.push(normalizedItem);
    }
  }

  projectGallery.sort((a, b) => {
    const coverDiff = (b.isProjectCover ? 1 : 0) - (a.isProjectCover ? 1 : 0);
    if (coverDiff !== 0) return coverDiff;
    return (a.displayOrder ?? 999) - (b.displayOrder ?? 999);
  });

  for (const items of Object.values(towerGalleries)) {
    items.sort((a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999));
  }
  const firstTowerPhotos = Object.values(towerGalleries)[0] ?? [];
  const coverPhoto = projectGallery[0] ?? firstTowerPhotos[0] ?? null;

  return {
    coverPhoto,
    projectGallery,
    towerGalleries,
  };
}

/**
 * Computes which property listings currently inherit a given Project or Tower media item.
 */
export function findListingsInheritingMedia(
  media: PropertyMediaItem,
  properties: PropertyItem[],
  projects: DirectoryProject[]
): PropertyItem[] {
  const scope = media.scope || suggestScopeForCategory(media.category);
  if (scope === 'UNIT') return [];

  const targetKey = normalizeProjectKey(media.projectName);
  const targetTower = (media.towerName || '').trim().toLowerCase();

  return properties.filter((prop) => {
    const matchedProj = matchProjectForProperty(prop, projects);
    const propKey = normalizeProjectKey(matchedProj?.officialName || prop.projectName);
    const sameProj =
      (media.projectId && matchedProj?.id === media.projectId) ||
      (targetKey && propKey && (targetKey === propKey || targetKey.includes(propKey) || propKey.includes(targetKey)));

    if (!sameProj) return false;
    if (scope === 'TOWER' && targetTower) {
      const propTower = extractTowerFromUnitOrProperty(prop).toLowerCase();
      return propTower === targetTower;
    }
    return true;
  });
}

export interface RecoverableExteriorCandidate {
  mediaItem: PropertyMediaItem;
  sourceProperty: PropertyItem;
  matchedProject: DirectoryProject | null;
  suggestedScope: 'PROJECT' | 'TOWER';
  suggestedCategory: ProjectMediaCategory | TowerMediaCategory;
  eligibleSiblingCount: number;
}

/**
 * Scans all individual properties for exterior/building/common photographs that were uploaded
 * exclusively on a single listing (e.g. an exterior photograph uploaded to one unit in
 * World Trade Center, Kharadi) and prepares them for recovery into the Centralized Project Media Library.
 */
export function scanRecoverableExteriorPhotos(
  properties: PropertyItem[],
  projects: DirectoryProject[],
  centralMediaLibrary: PropertyMediaItem[]
): RecoverableExteriorCandidate[] {
  const existingCentralUrls = new Set(centralMediaLibrary.map((m) => m.url));
  const candidates: RecoverableExteriorCandidate[] = [];

  for (const prop of properties) {
    const items = prop.mediaItems || [];
    for (const item of items) {
      if (existingCentralUrls.has(item.url)) continue;

      const isExteriorOrCommon =
        (PROJECT_MEDIA_CATEGORIES as readonly string[]).includes(item.category) ||
        item.category === 'Exterior' ||
        item.category === 'Building' ||
        item.category === 'Amenities' ||
        (TOWER_MEDIA_CATEGORIES as readonly string[]).includes(item.category);

      if (!isExteriorOrCommon) continue;

      const matchedProject = matchProjectForProperty(prop, projects);
      const suggestedScope: 'PROJECT' | 'TOWER' = (
        TOWER_MEDIA_CATEGORIES as readonly string[]
      ).includes(item.category)
        ? 'TOWER'
        : 'PROJECT';

      const suggestedCategory: ProjectMediaCategory | TowerMediaCategory =
        item.category === 'Exterior' || item.category === 'Building'
          ? 'Building Exterior'
          : item.category === 'Amenities'
            ? 'Common Amenities'
            : (item.category as ProjectMediaCategory | TowerMediaCategory);

      const propKey = normalizeProjectKey(matchedProject?.officialName || prop.projectName);
      const siblings = properties.filter(
        (other) =>
          other.id !== prop.id &&
          normalizeProjectKey(other.projectName) === propKey
      );

      candidates.push({
        mediaItem: item,
        sourceProperty: prop,
        matchedProject,
        suggestedScope,
        suggestedCategory,
        eligibleSiblingCount: siblings.length,
      });
    }
  }

  return candidates;
}

/**
 * Central project media is hydrated exclusively from the live TLC backend API.
 * No static placeholder or bundled snapshot media is embedded in client code.
 */
export function buildInitialCentralMediaLibrary(): PropertyMediaItem[] {
  return [];
}
