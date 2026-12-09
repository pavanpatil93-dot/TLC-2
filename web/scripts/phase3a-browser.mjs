import assert from "node:assert/strict";
import {mkdir} from "node:fs/promises";
import {chromium} from "playwright";
const out=process.env.PHASE3A_BROWSER_OUT||"phase3a-browser";
await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true});
try{
 for(const width of [1440,768,390,320]){
  const page=await browser.newPage({viewport:{width,height:900}});
  const errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.goto("http://127.0.0.1:4173/internal/property-intelligence",{waitUntil:"networkidle"});
  await page.getByRole("heading",{name:"Sample commercial office"}).waitFor();
  assert.ok(await page.getByRole("heading",{name:"Reviewer sign-in"}).isVisible());
  assert.ok(await page.getByText("Approved photography pending").isVisible());
  await page.locator("#simulator input[type=number]").first().fill("90000000");
  const acquisitionDate=page.locator('#cashflow input[type=date]');
  await acquisitionDate.fill("2026-01-01");
  await page.locator("#simulator").getByText("8.00%",{exact:true}).first().waitFor();
  await acquisitionDate.fill("2029-01-01");
  await page.locator("#simulator").getByText("8.80%",{exact:true}).first().waitFor();
  await acquisitionDate.fill("2031-01-01");
  await page.locator("#cashflow").getByText("Outside active lease or date invalid",{exact:true}).waitFor();
  await acquisitionDate.fill("2026-01-01");
  const n=page.locator("#simulator input[type=number]");
  await n.nth(1).fill("5");await n.nth(2).fill("30000");await n.nth(3).fill("0");await n.nth(4).fill("0");await n.nth(5).fill("0");await n.nth(6).fill("");await n.nth(7).fill("");
  await page.locator("#simulator").getByText("₹9,45,30,000",{exact:true}).first().waitFor();
  await n.nth(1).fill("-1");
  await page.getByText("Invalid inputs:",{exact:false}).waitFor();
  await page.getByRole("button",{name:"Reset scenarios"}).click();
  assert.equal(await n.first().inputValue(),"100000000");
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+1);
  assert.equal(overflow,false,"horizontal document overflow at "+width+"px");
  assert.deepEqual(errors,[],"JavaScript errors at "+width+"px");
  await page.evaluate(()=>window.scrollTo(0,0));
  if(width===1440||width===390)await page.screenshot({path:out+"/sample-"+width+".png",fullPage:true});
  await page.emulateMedia({media:"print"});
  assert.equal(await page.locator("#simulator input").first().isVisible(),false);
  assert.ok(await page.locator("#simulator").getByText("₹10,00,00,000",{exact:true}).first().isVisible());
  console.log("PASS "+width+"px: synthetic page, price/date scenarios, costs, zero loan, validation, overflow, print and no runtime errors");
  await page.close();
 }
}finally{await browser.close();}
