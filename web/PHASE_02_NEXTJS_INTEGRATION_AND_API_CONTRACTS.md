# TLC V2.0 — Phase 02: Next.js (`web/`) Integration & Backend API Contracts

**Repository:** `pavanpatil93-dot/TLC-2`  
**Authoritative Integration Branch:** `integration/tlc-broker-production-release`  
**Frontend Feature Branch:** `feature/phase-02-centralized-project-media`  
**Website Source Directory:** `web/`

---

## 1. Phase 02 Frontend Module Map (Drop-In Next.js Compatible)

All Phase 02 components and pure TypeScript modules are strict, framework-agnostic React + Tailwind CSS modules that drop directly into `web/src/`:

| Live Preview Path | Production `web/` Target Path | Purpose |
| :--- | :--- | :--- |
| `/src/types/tlc.ts` | `web/src/types/tlc.ts` | Centralized Media Scopes (`PROJECT`, `TOWER`, `UNIT`), 18 Canonical Categories, Approval Status, Usage Rights |
| `/src/utils/projectMedia.ts` | `web/src/lib/projectMedia.ts` | 5-Step Property Media Resolution Engine, Tower Parser (`T.1-208` -> `Tower 1`), Historical Exterior Photo Recovery Scanner |
| `/src/utils/whatsapp.ts` | `web/src/lib/whatsapp.ts` | Canonical property URLs (`https://theleasingcompany.in/properties/[code]?ref=[accountId]`) & personalized broker attribution |
| `/src/components/PropertyCard.tsx` | `web/src/components/PropertyCard.tsx` | Inventory-first card with 5-step cover resolution, `"Project Photograph — Not Actual Unit"` badge, Carpet-locked commercial rent/sq.ft., and WhatsApp logo |
| `/src/components/PropertyDetailDrawer.tsx` | `web/src/components/PropertyDetailDrawer.tsx` | Property detail view with inherited vs actual unit badges, canonical referral URL bar, and verified specs |
| `/src/screens/DashboardScreen.tsx` | `web/src/app/page.tsx` | Promotional-free homepage with `Commercial`, `Residential`, `Land`, `Investment`, `Buy` & `Rent / Lease`, and East Pune priority micro-markets |
| `/src/screens/ProjectDirectoryScreen.tsx` | `web/src/app/projects/page.tsx` | Project page with project cover, common exterior gallery, tower-wise photo switcher, real calculated rent/price ranges, and enquiry + site visit drawer |
| `/src/screens/PropertyUploadScreen.tsx` | `web/src/app/upload/page.tsx` | Multi-photo upload studio with 18 categories, auto-scope suggestion, mobile camera capture (`capture="environment"`), and reusable project photos preview |
| `/src/components/CentralizedMediaAdminPanel.tsx` | `web/src/components/admin/CentralizedMediaAdminPanel.tsx` | Admin Media Management & Historical Exterior Photo Recovery (WTC Kharadi recovery workflow) |

---

## 2. Required Backend API Contracts & Supabase Dependencies (For ChatGPT Backend Integration)

No database migrations or public storage bucket changes have been executed from the frontend. To persist the Centralized Project Media Library in Supabase on `integration/tlc-broker-production-release`, wire the following API routes in `web/src/app/api/`:

### A. `GET /api/projects/[projectId]/media`
Returns approved `PROJECT` and `TOWER` media items for a canonical project (`prj-wtc-kharadi`, etc.) so listings without unit photos inherit tower/project exteriors automatically.

```json
{
  "projectId": "prj-wtc-kharadi",
  "projectName": "World Trade Center",
  "media": [
    {
      "id": "cm-wtc-tower-2-ext",
      "url": "https://...",
      "scope": "TOWER",
      "category": "Tower Exterior",
      "projectId": "prj-wtc-kharadi",
      "towerName": "Tower 2",
      "approvedForPublic": true,
      "approvalStatus": "Approved",
      "isProjectCover": true,
      "usageRights": "Shared Project Reuse"
    }
  ]
}
```

### B. `POST /api/media/upload-url` (Signed Private Upload)
Generates a signed upload URL to a **private/staged** Supabase Storage path (`project-media-staging/{projectId}/{uuid}.{ext}`). Never auto-publishes to public buckets before admin review.

### C. `POST /api/media/register`
Registers uploaded photograph metadata with `approvalStatus = 'Pending Review'` and `approvedForPublic = false`:
- `scope`: `'PROJECT' | 'TOWER' | 'UNIT'`
- `category`: one of the 18 canonical categories
- `projectId`, `projectName`, `towerName`, `propertyId`, `sourcePropertyCode`
- `uploadedBy`, `uploadedByRole`, `usageRights`

### D. `PATCH /api/admin/media/[mediaId]/review`
Admin-only endpoint (`ADMIN` / `MANAGER` session check required) to:
- Approve or Reject a photograph (`approvalStatus: 'Approved' | 'Rejected'`, `approvedForPublic: boolean`)
- Reclassify `scope` (`PROJECT` / `TOWER` / `UNIT`), `category`, `projectName`, or `towerName`
- Promote a photograph to Project Cover (`isProjectCover: true`)

### E. `POST /api/admin/media/recover-exterior`
Admin-only recovery endpoint that promotes historical exterior/tower/common photographs previously uploaded to a single property record (such as `LO-028` in World Trade Center, Kharadi) into the Centralized Project/Tower Media Library without altering or exposing any `UNIT`-scoped interior photos.
