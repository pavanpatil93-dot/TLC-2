import test from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import {readFileSync} from "node:fs";
const source=readFileSync(new URL("../lib/public-inventory.ts",import.meta.url),"utf8");
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {toPublicListings,toPublicProjects,resolvePublicProject,approvedPublicationKeys}=await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));
const specs=[
["Commercial Lease Inventory","Project / Building Name","Asset Type","Total Carpet Area (Sq Ft)","Asking Rent / Month (₹)","lease"],
["Commercial Resale Inventory","Project / Building Name","Asset Type","Total Carpet Area (Sq Ft)","Base / Agreement Value (₹)","sale"],
["Residential Under Construction","Project Name","Configuration","Carpet Area (Sq Ft)","Agreement Value (₹)","sale"],
["Residential Resale","Society / Project Name","Configuration","Carpet Area (Sq Ft)","Asking Price (₹)","sale"],
["Residential Rentals","Society / Project Name","Configuration","Carpet Area (Sq Ft)","Asking Rent / Month (₹)","lease"]];
for(const [tab,project,asset,area,price,tx] of specs){
 const h=["Unit ID",project,"Location",asset,area,price,"Inventory Status","Verification Status","Duplicate Check","Owner / Developer Phone","Remarks","",""];
 const r=["FIXTURE-1","Example Building","Example Area","Office","500","45000","Available","Confirmed / Verified","Clear","PRIVATE_PHONE","PRIVATE_REMARK","",""];
 const approved=approvedPublicationKeys(JSON.stringify([tab+":FIXTURE-1"]));
 test(tab+" maps only approved public fields",()=>{const [p]=toPublicListings(tab,[h,r],approved);assert.equal(p.priceInr,45000);assert.equal(p.areaSqFt,500);assert.equal(p.transaction,tx);assert.equal(p.title,"Example Building");assert.doesNotMatch(JSON.stringify(p),/PRIVATE_|owner|remarks/i);});
 test(tab+" fails closed",()=>{assert.deepEqual(toPublicListings(tab,[h,r],new Set()),[]);assert.deepEqual(toPublicListings(tab,[h,r,r],approved),[]);for(const [i,v] of [[6,"Archived"],[7,"Pending"],[8,"Duplicate"],[1,"Call 9999999999"]]){const bad=[...r];bad[i]=v;assert.deepEqual(toPublicListings(tab,[h,bad],approved),[]);}assert.deepEqual(toPublicListings(tab,[h.slice(1),r.slice(1)],approved),[]);});
}

test("residential primary carpet and construction fields",()=>{
 const tab="Residential Under Construction";
 const h=["Unit ID","Project Name","Location","Configuration","Carpet Area (Sq Ft)","Agreement Value (₹)","Inventory Status","Verification Status","Duplicate Check","Total Carpet Area (Sq Ft)","Construction Stage","Target Possession Date"];
 const r=["FIXTURE-2","Example","Pune","2 BHK","800","8000000","Available","Confirmed / Verified","Clear","850","Foundation","2028-12-01"];
 const [p]=toPublicListings(tab,[h,r],new Set([tab+":FIXTURE-2"]));
 assert.equal(p.areaSqFt,800);assert.equal(p.constructionStatus,"Foundation");assert.equal(p.targetPossessionDate,"2028-12-01");
 const stats={rows:0,eligible:0,rejected:{},schemaValid:false};
 const bad=[...r];bad[0]="FIXTURE-3";bad[7]="Pending";
 assert.deepEqual(toPublicListings(tab,[h,r,bad],new Set(),stats),[]);
 assert.deepEqual(stats,{rows:2,eligible:1,rejected:{verification:1},schemaValid:true});
});

test("verified test records stay out of the public inventory",()=>{
 const [tab,project,asset,area,price]=specs[0];
 const h=["Unit ID",project,"Location",asset,area,price,"Inventory Status","Verification Status","Duplicate Check"];
 const r=["TEST-CL-001","Example Building","Kharadi","Office","500","45000","Available","Confirmed / Verified","Clear"];
 assert.deepEqual(toPublicListings(tab,[h,r],new Set([tab+":"+r[0]])),[]);
});

test("Gera Imperium Alpha aliases resolve to the same Kharadi inventory", () => {
  const [alias, canonical] = toPublicProjects([
    ["Project Name", "Project ID", "Location"],
    ["Gera Imperium Alpha, Kharadi", "CP-0135", "Pune"],
    ["Gera Imperium Alpha", "CP-0197", "Kharadi"]
  ]);
  const office = { projectName: "Gera Imperium Alpha", projectSlug: "gera-imperium-alpha", projectId: "CP-0197", location: "Kharadi", type: "lease" };
  const listings = [
    { ...office, id: "approved-lease" },
    { ...office, id: "approved-resale", type: "resale" },
    { ...office, id: "wrong-location", projectId: "CP-OTHER", location: "Viman Nagar" },
    { ...office, id: "residential", type: "residential" }
  ];
  for (const slug of ["gera-imperium-alpha", alias.slug, "geras-imperium-alpha"]) {
    const page = resolvePublicProject(slug, listings, [alias, canonical]);
    assert.equal(page.slug, canonical.slug);
    assert.equal(page.location, "Kharadi");
    assert.deepEqual(page.units.map(unit => unit.id), ["approved-lease", "approved-resale"]);
  }
});

test("a directory project URL uses the known location and does not infer missing building details", () => {
  const [spec] = toPublicProjects([
    ["Project Name", "Project ID", "Location"],
    ["Sample Business Park", "CP-0111", "Baner"]
  ]);
  const listings = [
    { id: "baner-office", projectName: spec.projectName, projectSlug: spec.slug, projectId: spec.projectId, location: "Baner", type: "lease" },
    { id: "kharadi-office", projectName: spec.projectName, projectSlug: spec.slug, projectId: "CP-0222", location: "Kharadi", type: "lease" }
  ];
  const page = resolvePublicProject("sample-business-park-baner", listings, [spec]);
  assert.deepEqual(page.units.map(unit => unit.id), ["baner-office"]);
  assert.equal(page.spec.developer, "");
  assert.equal(page.spec.parkingRatio, "");
  assert.equal(page.spec.amenities, "");
  assert.equal(page.spec.completionStatus, "");
  assert.equal(resolvePublicProject("unknown-building", listings, [spec]), null);
});
