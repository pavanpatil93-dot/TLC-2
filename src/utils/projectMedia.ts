import {
  DirectoryProject,
  MediaCategory,
  MediaScope,
  ProjectMediaCategory,
  PropertyItem,
  PropertyMediaItem,
  TowerMediaCategory,
  UnitMediaCategory,
} from '../types/tlc';

export const PROJECT_MEDIA_CATEGORIES: ProjectMediaCategory[] = [
  'Building Elevation',
  'Building Exterior',
  'Common Entrance',
  'Reception Lobby',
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
  'Actual Office Interiors',
  'Workstations',
  "Director's Cabin",
  'Conference Room',
  'Pantry',
  'Private Washroom',
  'Frontage',
  'Actual Unit Floor Plan',
  'Private Balcony or View',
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
  property: Pick<PropertyItem, 'projectId' | 'projectName'>,
  projects: DirectoryProject[]
): DirectoryProject | null {
  if (property.projectId) {
    const byId = projects.find((p) => p.id === property.projectId);
    if (byId) return byId;
  }
  const propKey = normalizeProjectKey(property.projectName);
  if (!propKey) return null;
  return (
    projects.find((prj) => {
      const k1 = normalizeProjectKey(prj.officialName);
      const k2 = normalizeProjectKey(prj.alternateName);
      return (
        k1 === propKey ||
        (k2 && k2 === propKey) ||
        k1.includes(propKey) ||
        propKey.includes(k1)
      );
    }) ?? null
  );
}

export function isMediaApproved(item: PropertyMediaItem): boolean {
  if (item.approvalStatus) {
    return item.approvalStatus === 'Approved' && item.approvedForPublic;
  }
  return item.approvedForPublic;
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
      : (property.images || []).map((url, idx) => ({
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

  const eligibleOwnUnit = ownMediaItems.filter((m) => {
    const okApproval = includePendingForStaff || isMediaApproved(m);
    if (!okApproval) return false;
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

    for (const m of centralMediaLibrary) {
      if (!(includePendingForStaff || isMediaApproved(m))) continue;
      if (seenUrls.has(m.url)) continue;

      const itemProjectKey = normalizeProjectKey(m.projectName);
      const sameProject =
        (matchedProject && m.projectId === matchedProject.id) ||
        (itemProjectKey && (itemProjectKey === projectKey || itemProjectKey.includes(projectKey) || projectKey.includes(itemProjectKey)));

      if (!sameProject) continue;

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
            inheritedBadgeText: 'Project Photograph — Not Actual Unit',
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
          inheritedBadgeText: 'Project Photograph — Not Actual Unit',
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
    if (scope === 'UNIT') continue;

    const itemKey = normalizeProjectKey(m.projectName);
    const matchesProject =
      m.projectId === project.id ||
      (itemKey &&
        (itemKey === projectKey ||
          (altKey && itemKey === altKey) ||
          itemKey.includes(projectKey) ||
          projectKey.includes(itemKey)));

    if (!matchesProject) continue;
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
 * Generates clean, honest architectural SVG data-URI illustrations for verified East Pune projects
 * ONLY as initial centralized project library entries (never generic stock photos or fake interiors).
 */
export function buildInitialCentralMediaLibrary(): PropertyMediaItem[] {
  const makeArchitecturalSvgUrl = (
    title: string,
    subtitle: string,
    accentHex: string,
    towerLabel: string
  ) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500" width="800" height="500">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#182026"/>
          <stop offset="100%" stop-color="#25313A"/>
        </linearGradient>
      </defs>
      <rect width="800" height="500" fill="url(#sky)"/>
      <g stroke="#34434E" stroke-width="1" opacity="0.45">
        <line x1="0" y1="410" x2="800" y2="410"/>
        <line x1="100" y1="70" x2="100" y2="410"/>
        <line x1="700" y1="70" x2="700" y2="410"/>
      </g>
      <!-- Architectural Campus Silhouette -->
      <rect x="150" y="130" width="140" height="280" rx="4" fill="#1F2930" stroke="${accentHex}" stroke-width="2"/>
      <rect x="315" y="95" width="170" height="315" rx="4" fill="#232E36" stroke="${accentHex}" stroke-width="2.5"/>
      <rect x="510" y="150" width="140" height="260" rx="4" fill="#1F2930" stroke="${accentHex}" stroke-width="2"/>
      <!-- Facade Grid Lines -->
      <g stroke="#4A5B68" stroke-width="1.5" opacity="0.7">
        <line x1="170" y1="165" x2="270" y2="165"/>
        <line x1="170" y1="205" x2="270" y2="205"/>
        <line x1="170" y1="245" x2="270" y2="245"/>
        <line x1="170" y1="285" x2="270" y2="285"/>
        <line x1="170" y1="325" x2="270" y2="325"/>
        <line x1="340" y1="135" x2="460" y2="135"/>
        <line x1="340" y1="175" x2="460" y2="175"/>
        <line x1="340" y1="215" x2="460" y2="215"/>
        <line x1="340" y1="255" x2="460" y2="255"/>
        <line x1="340" y1="295" x2="460" y2="295"/>
        <line x1="340" y1="335" x2="460" y2="335"/>
        <line x1="530" y1="190" x2="630" y2="190"/>
        <line x1="530" y1="230" x2="630" y2="230"/>
        <line x1="530" y1="270" x2="630" y2="270"/>
        <line x1="530" y1="310" x2="630" y2="310"/>
      </g>
      <rect x="40" y="34" width="250" height="28" rx="4" fill="${accentHex}"/>
      <text x="54" y="53" font-family="Inter, system-ui, sans-serif" font-size="12" font-weight="700" fill="#121619">${towerLabel}</text>
      <text x="40" y="452" font-family="Inter, system-ui, sans-serif" font-size="22" font-weight="700" fill="#F5F5F2">${title}</text>
      <text x="40" y="476" font-family="Inter, system-ui, sans-serif" font-size="13" font-weight="500" fill="#9AA3A8">${subtitle}</text>
    </svg>`;
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  };

  return [
    {
      id: 'CENTRAL-WTC-EXT-01',
      url: makeArchitecturalSvgUrl(
        'World Trade Center Pune · Kharadi',
        'Project-Level Building Exterior · Shared Across Eligible WTC Listings',
        '#E96932',
        'PROJECT EXTERIOR · WTC PUNE'
      ),
      category: 'Building Exterior',
      scope: 'PROJECT',
      projectId: 'TLC-PRJ-003',
      projectName: 'World Trade Center Pune',
      isProjectCover: true,
      approvedForPublic: true,
      approvalStatus: 'Approved',
      watermarked: true,
      fileName: 'wtc-pune-kharadi-exterior-elevation.svg',
      uploadedBy: 'Pavan Patil',
      sourceAttribution: 'TLC Field Verification Desk',
      usageRights: 'TLC Field Team Verified',
      addedAt: '2026-12-01',
      approvedAt: '2026-12-01',
      approvedBy: 'Pavan Patil',
    },
    {
      id: 'CENTRAL-WTC-CAMPUS-02',
      url: makeArchitecturalSvgUrl(
        'World Trade Center Pune · Campus Plaza',
        'Common Campus Areas & Central Courtyard · Kharadi',
        '#38BDF8',
        'COMMON CAMPUS · WTC PUNE'
      ),
      category: 'Common Campus Areas',
      scope: 'PROJECT',
      projectId: 'TLC-PRJ-003',
      projectName: 'World Trade Center Pune',
      isProjectCover: false,
      approvedForPublic: true,
      approvalStatus: 'Approved',
      watermarked: true,
      fileName: 'wtc-pune-common-campus-plaza.svg',
      uploadedBy: 'Pavan Patil',
      sourceAttribution: 'TLC Field Verification Desk',
      usageRights: 'TLC Field Team Verified',
      addedAt: '2026-12-02',
      approvedAt: '2026-12-02',
      approvedBy: 'Pavan Patil',
    },
    {
      id: 'CENTRAL-WTC-TOWER1-03',
      url: makeArchitecturalSvgUrl(
        'World Trade Center · Tower 1',
        'Tower Lobby & High-Speed Elevator Concourse',
        '#F59E0B',
        'TOWER-LEVEL · TOWER 1 LOBBY'
      ),
      category: 'Tower Lobby',
      scope: 'TOWER',
      projectId: 'TLC-PRJ-003',
      projectName: 'World Trade Center Pune',
      towerName: 'Tower 1',
      isProjectCover: false,
      approvedForPublic: true,
      approvalStatus: 'Approved',
      watermarked: true,
      fileName: 'wtc-pune-tower-1-lobby.svg',
      uploadedBy: 'Sunil Mishra',
      sourceAttribution: 'TLC Commercial Team',
      usageRights: 'TLC Field Team Verified',
      addedAt: '2026-12-03',
      approvedAt: '2026-12-03',
      approvedBy: 'Pavan Patil',
    },
    {
      id: 'CENTRAL-EON1-EXT-01',
      url: makeArchitecturalSvgUrl(
        'EON Free Zone Phase 1 · Kharadi',
        'Project-Level Building Exterior · MIDC Knowledge Park SEZ',
        '#E96932',
        'PROJECT EXTERIOR · EON PHASE 1'
      ),
      category: 'Building Exterior',
      scope: 'PROJECT',
      projectId: 'TLC-PRJ-001',
      projectName: 'EON Free Zone Phase 1',
      isProjectCover: true,
      approvedForPublic: true,
      approvalStatus: 'Approved',
      watermarked: true,
      fileName: 'eon-free-zone-phase-1-exterior.svg',
      uploadedBy: 'Pavan Patil',
      sourceAttribution: 'TLC Field Verification Desk',
      usageRights: 'TLC Field Team Verified',
      addedAt: '2026-12-01',
      approvedAt: '2026-12-01',
      approvedBy: 'Pavan Patil',
    },
    {
      id: 'CENTRAL-GERA-ALPHA-EXT-01',
      url: makeArchitecturalSvgUrl(
        'Gera Imperium Alpha · Kharadi',
        'Project-Level Elevation & Common Entrance · Grant Road',
        '#22C55E',
        'PROJECT ELEVATION · GERA IMPERIUM ALPHA'
      ),
      category: 'Elevation',
      scope: 'PROJECT',
      projectId: 'TLC-PRJ-004',
      projectName: 'Gera Imperium Alpha',
      isProjectCover: true,
      approvedForPublic: true,
      approvalStatus: 'Approved',
      watermarked: true,
      fileName: 'gera-imperium-alpha-elevation.svg',
      uploadedBy: 'Pavan Patil',
      sourceAttribution: 'TLC Field Verification Desk',
      usageRights: 'TLC Field Team Verified',
      addedAt: '2026-12-02',
      approvedAt: '2026-12-02',
      approvedBy: 'Pavan Patil',
    },
    {
      id: 'CENTRAL-PANCHSHIL-TOWERS-EXT-01',
      url: makeArchitecturalSvgUrl(
        'Panchshil Towers · Kharadi',
        'Project-Level Residential Exterior & Clubhouse Podium',
        '#A855F7',
        'PROJECT EXTERIOR · PANCHSHIL TOWERS'
      ),
      category: 'Building Exterior',
      scope: 'PROJECT',
      projectId: 'TLC-PRJ-016',
      projectName: 'Panchshil Towers',
      isProjectCover: true,
      approvedForPublic: true,
      approvalStatus: 'Approved',
      watermarked: true,
      fileName: 'panchshil-towers-kharadi-exterior.svg',
      uploadedBy: 'Nikhil',
      sourceAttribution: 'TLC Residential Desk',
      usageRights: 'TLC Field Team Verified',
      addedAt: '2026-12-03',
      approvedAt: '2026-12-03',
      approvedBy: 'Pavan Patil',
    },
  ];
}
