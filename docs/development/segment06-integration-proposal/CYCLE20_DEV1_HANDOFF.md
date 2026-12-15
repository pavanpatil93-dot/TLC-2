# Cycle 20 | DEV1 review only

Segment 06 #116 at 12bc1c905625bab0d658e1ce97373274806c80f1 passed seven PR runs and one push run. Combined run 49638357661 passed 252 cases against the pinned candidate. This does not validate the central runtime.

DEV1 #128 at fd5e35130c4227d009aa977632ea5331676ff915 failed run 49637900724 after 28 detail assertions. The server requires verified commercial inventory. Remove the client pending WhatsApp exception and test both pending and verified projections. Sale fixtures inherited a ₹60,000 canonical amount while setting a ₹9,000,000 mirror. Exercise rejection separately and set matching amounts for valid sale and pre-leased cases.

Local disposable Node 24 run reproduced both failures sequentially and passed 52 discovery assertions with this proposal. Local runner rewrote JS import extensions to TS and marked type-only imports for native transform. No shared branch applied. DEV1 should run the complete workflow after review.

## Registration decision

#128 and #125 dd23bcf each match only 11/29 original anchors. server/app.ts edits 4 and 6–21 and server/roles.ts edit 1 need reconciliation. API client 5/5 and dashboard 2/2 are textual matches only. Keep the original pin intact. Require DEV1 scope per Cycle 19 before registration, including authoritative actor and division, transactional revision and evidence, and alternate writers. No release clearance.

## Proposed diff for the specified #128 revision only

```diff
diff --git a/scripts/test-public-discovery-privacy.mts b/scripts/test-public-discovery-privacy.mts
index b451b23..979688b 100644
--- a/scripts/test-public-discovery-privacy.mts
+++ b/scripts/test-public-discovery-privacy.mts
@@ -25,5 +25,9 @@ eq(isPublicDiscoveryRow(pub), true, 'public projection accepted');
 eq(isPublicDiscoveryRow(raw), false, 'raw private row rejected');
-eq(isVerifiedPublicAvailable(pending), true, 'existing exact-source WhatsApp policy');
+eq(isVerifiedPublicAvailable(pending), false, 'WhatsApp provenance cannot replace verification');
 eq(isVerifiedPublicAvailable({ ...pending, sourceRef: 'unapproved' }), false, 'unapproved source rejected server-side');
-eq(isPublicDiscoveryRow(waPub), true, 'existing public WA exception retained');
+eq(isPublicDiscoveryRow(waPub), false, 'pending WhatsApp projection excluded');
+eq(discoveryRows([pub, waPub], false), [pub], 'mixed public feed excludes pending WhatsApp');
+const verifiedWa = { ...pending, verificationStatus: VerificationStatus.VERIFIED };
+eq(isVerifiedPublicAvailable(verifiedWa), true, 'verified commercial WhatsApp listing eligible');
+eq(isPublicDiscoveryRow(projectPublicProperty(verifiedWa)), true, 'verified WhatsApp projection accepted');
 eq(isPublicDiscoveryRow(staff), false, 'staff reverification projection rejected');
@@ -50,4 +54,5 @@ eq(calculateRateForBasis(pub, AreaRateBasis.CARPET), 150, 'carpet remains distin
 eq(calculateRateForBasis({ ...pub, builtUpAreaSqFt: null }, AreaRateBasis.BUILT_UP), null, 'no carpet substitution');
-eq(calculateRateForBasis({ ...pub, tab: InventoryTab.OFFICE_OUTRIGHT, transactionType: 'Sale', priceSale: 9000000 }, AreaRateBasis.BUILT_UP), 15000, 'sale built-up PSF');
-eq(calculateRateForBasis({ ...pub, tab: InventoryTab.PRE_LEASED, transactionType: 'Pre-Leased', priceSale: 9000000 }, AreaRateBasis.BUILT_UP), 15000, 'pre-leased price not rent');
+eq(calculateRateForBasis({ ...pub, tab: InventoryTab.OFFICE_OUTRIGHT, transactionType: 'Sale', priceSale: 9000000 }, AreaRateBasis.BUILT_UP), null, 'conflicting sale amounts rejected');
+eq(calculateRateForBasis({ ...pub, tab: InventoryTab.OFFICE_OUTRIGHT, transactionType: 'Sale', priceOrRent: 9000000, priceSale: 9000000 }, AreaRateBasis.BUILT_UP), 15000, 'sale built-up PSF');
+eq(calculateRateForBasis({ ...pub, tab: InventoryTab.PRE_LEASED, transactionType: 'Pre-Leased', priceOrRent: 9000000, priceSale: 9000000 }, AreaRateBasis.BUILT_UP), 15000, 'pre-leased price not rent');
 const screen = readFileSync(new URL('../src/screens/ExploreScreen.tsx', import.meta.url), 'utf8');
diff --git a/src/utils/publicPropertySearch.ts b/src/utils/publicPropertySearch.ts
index 0b349dd..d7f5d95 100644
--- a/src/utils/publicPropertySearch.ts
+++ b/src/utils/publicPropertySearch.ts
@@ -29,8 +29,3 @@ export function isPublicDiscoveryRow(p: PropertyItem): boolean {
       p.submittedById || p.submittedByName || p.submittedByRole || p.adminFollowUpAt || p.sourceMissingDetectedAt) return false;
-  if (p.verificationStatus === VerificationStatus.VERIFIED) return p.source === 'TLC Verified Inventory';
-  // Retain the existing server-approved WhatsApp exception only in its
-  // public-projected, explicitly unconfirmed form; never infer it from raw rows.
-  return p.verificationStatus === VerificationStatus.PENDING &&
-    /^WA-/i.test(p.propertyCode) && p.availabilityStatus === AvailabilityStatus.AVAILABLE &&
-    p.source === 'Availability subject to confirmation';
+  return p.verificationStatus === VerificationStatus.VERIFIED && p.source === 'TLC Verified Inventory';
 }
```
