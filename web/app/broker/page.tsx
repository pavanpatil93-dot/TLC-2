import type {Metadata} from "next";
import {notFound} from "next/navigation";
import {readBrokerCatalog} from "../../lib/broker-catalog-server";
import BrokerFinder from "./broker-finder";
import {brokerMode} from "../../lib/broker-release";
export const dynamic="force-dynamic";
export const revalidate=0;
export const metadata:Metadata={title:"TLC Broker Network | The Leasing Company",robots:{index:false,follow:false}};
export default async function Page({searchParams}:{searchParams:Promise<{ref?:string}>}){
 const mode=brokerMode(process.env.VERCEL_ENV,process.env.TLC_BROKER_LIVE_RELEASE);
 if(mode==="disabled")notFound();
 const [catalog,params]=await Promise.all([readBrokerCatalog(),searchParams]);
 return <BrokerFinder listings={catalog.listings} status={catalog.status} initialRef={typeof params.ref==="string"?params.ref:""} live={mode==="live"}/>;
}
