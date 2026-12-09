import type { Metadata } from "next";
import { canonicalOrigin, homepageDescription, homepageTitle, productionIndexing } from "../lib/site-seo";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(canonicalOrigin),
  title: homepageTitle,
  description: homepageDescription,
  robots: { index: productionIndexing, follow: productionIndexing }
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en-IN"><body>{children}</body></html>;
}
