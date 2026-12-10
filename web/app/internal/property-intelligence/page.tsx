import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Workbench from "./workbench";
export const metadata:Metadata={title:"TLC Property Intelligence — Internal Review",robots:{index:false,follow:false}};
export const dynamic="force-dynamic";
export const revalidate=0;
export default function Page(){
 if(process.env.VERCEL_ENV!=="preview"||process.env.TLC_PHASE3A_ENABLED!=="true")notFound();
 return <Workbench today={new Date(Date.now()+19800000).toISOString().slice(0,10)}/>;
}
