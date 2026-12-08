import { redirect } from "next/navigation";
import LoginForm from "./login-form";

export const dynamic = "force-dynamic";

export default function LoginPage() {
  if (process.env.TLC_STAFF_SIGN_IN === "enabled" && process.env.TLC_PUBLIC_ONBOARDING !== "enabled") redirect("/staff");
  return <LoginForm/>;
}
