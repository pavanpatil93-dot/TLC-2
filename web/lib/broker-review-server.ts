import "server-only";
import {google} from "googleapis";
import {INVENTORY_TABS,toPublicListings,type InventoryTab} from "./public-inventory";
import {reviewBrokerCandidate} from "./broker-catalog";
// Call only from an authenticated administrator review endpoint. No approvals or sheet edits.
export async function readBrokerReviewCandidates(tab:InventoryTab){
 if(!INVENTORY_TABS.includes(tab))throw Error("Invalid inventory tab");
 const email=process.env.TLC_GOOGLE_SERVICE_ACCOUNT_EMAIL,key=process.env.TLC_GOOGLE_PRIVATE_KEY?.replace(/\\n/g,"\n"),spreadsheetId=process.env.TLC_MASTER_SHEET_ID;
 if(!email||!key||!spreadsheetId)throw Error("Read-only inventory unavailable");
 const auth=new google.auth.JWT({email,key,scopes:["https://www.googleapis.com/auth/spreadsheets.readonly"]});
 const sheets=google.sheets({version:"v4",auth});
 const {data}=await sheets.spreadsheets.values.get({spreadsheetId,range:"'"+tab+"'!A1:BN",valueRenderOption:"UNFORMATTED_VALUE"},{timeout:6500,retry:false});
 const values=(data.values??[]).map(row=>row.map(v=>String(v??"")));
 const [header,...rows]=values;
 const idIndex=header?.map(v=>v.trim()).indexOf("Unit ID")??-1;
 if(idIndex<0)throw Error("Invalid inventory header");
 const keys=new Set(rows.map(r=>r[idIndex]?.trim()).filter(Boolean).map(id=>tab+":"+id));
 const candidates=toPublicListings(tab,values,keys).map(reviewBrokerCandidate).filter((v):v is NonNullable<typeof v>=>v!==null);
 return candidates.sort((a,b)=>a.projection.project.localeCompare(b.projection.project)||a.propertyKey.localeCompare(b.propertyKey));
}
