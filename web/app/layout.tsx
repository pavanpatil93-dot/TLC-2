import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "The Leasing Company | Pune Commercial & Residential Real Estate", description: "Find offices, shops, showrooms, pre-leased investments and homes in Pune with The Leasing Company.", robots: { index: false, follow: false } };
export default function RootLayout({ children }: Readonly<{children: React.ReactNode}>) { return <html lang="en-IN"><body>{children}</body></html>; }
