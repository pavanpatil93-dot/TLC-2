import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "The Leasing Company | Pune Commercial & Residential Real Estate", description: "Find offices, shops, showrooms, pre-leased investments and homes in Pune with The Leasing Company.", metadataBase: new URL("https://www.theleasingcompany.in"), robots: { index: process.env.VERCEL_ENV === "production", follow: process.env.VERCEL_ENV === "production" } };
export default function RootLayout({ children }: Readonly<{children: React.ReactNode}>) { return <html lang="en-IN"><body>{children}</body></html>; }
