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

export function matchProjectForProperty(
  property: Pick<PropertyItem, 'projectId' | 'projectName'> & Partial<Pick<PropertyItem, 'portfolio'>>,
  projects: DirectoryProject[]
): DirectoryProject | null {
  // A validated canonical link outranks legacy name matching. A stale or foreign
  // link must not inherit another building's approved photos or specifications.
  if (property.projectId) {
    const linked=projects.find(p=>p.id===property.projectId);
    if (!linked || (property.portfolio && linked.division!==property.portfolio)) return null;
    const key=normalizeProjectKey(property.projectName);
    return !key || normalizeProjectKey(linked.officialName)===key || normalizeProjectKey(linked.alternateName)===key ? linked : null;
  }
  // Prefer literal building and tower names before legacy alias normalization.
  const literal = property.projectName?.trim().toLowerCase();
  const literalMatches = literal ? projects.filter(p => p.officialName?.trim().toLowerCase() === literal) : [];
  if (literalMatches.length) {
    if (literalMatches.length === 1) return !property.portfolio || literalMatches[0].division===property.portfolio ? literalMatches[0] : null;
    const eligible = property.portfolio
      ? literalMatches.filter(p => p.division === property.portfolio)
      : literalMatches;
    return eligible.find(p => p.id === property.projectId) ??
      (eligible.length === 1 ? eligible[0] : null);
  }
  const key = normalizeProjectKey(property.projectName);
  if (!key) return null;
  const exact = projects.filter(p => (!property.portfolio||p.division===property.portfolio) && normalizeProjectKey(p.officialName) === key);
  if (exact.length) return exact.length === 1 ? exact[0] : null;
  const aliases = projects.filter(p => (!property.portfolio||p.division===property.portfolio) && normalizeProjectKey(p.alternateName) === key);
  return aliases.length === 1 ? aliases[0] : null;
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
    .map((m) => ({
      id: m.id,
      url: m.url,
      category: m.category,
      caption: m.caption,
      scope: 'UNIT',
      isInherited: false,
      inheritedBadgeText: null,
      sourceLabel: `Actual Unit (${property.propertyCode})`,
      displayOrder: m.displayOrder,
    }));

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
          towerPhotos.push({
            id: m.id,
            url: m.url,
            category: m.category,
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
        projectPhotos.push({
          id: m.id,
          url: m.url,
          category: m.category,
          caption: m.caption,
          scope: 'PROJECT',
          isInherited: true,
          inheritedBadgeText: m.caption?.includes("Artist's impression")
            ? "Artist's impression"
            : 'Project Photograph — Not Actual Unit',
          sourceLabel: `${m.projectName || property.projectName} (${m.category})`,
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

    if (scope === 'TOWER' && m.towerName) {
      const tName = m.towerName.trim();
      if (!towerGalleries[tName]) towerGalleries[tName] = [];
      towerGalleries[tName].push(m);
    } else {
      projectGallery.push(m);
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
