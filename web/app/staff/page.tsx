import type { Metadata } from "next";
import SiteHeader from "../../components/site-header";
import SiteFooter from "../../components/site-footer";
import { staffSignInConfigured } from "../../lib/server/authorization";
import StaffSignIn from "./sign-in";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Staff Sign In | The Leasing Company",
  robots: { index: false, follow: false }
};

export default function StaffPage() {
  return <><SiteHeader/><main className="account-page"><div className="account-card">
    <h1>TLC staff sign-in</h1>
    {staffSignInConfigured() ? <StaffSignIn/> : <p className="empty-note">Staff sign-in is awaiting setup.</p>}
  </div></main><SiteFooter/></>;
}
