import "server-only";
import { SignJWT, jwtVerify } from "jose";

export const referralIdPattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
export const unitCodePattern = /^[a-z0-9_-]{1,64}$/i;
const tokenPattern = /^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+){2}$/;
const issuer = "theleasingcompany.in";

type BrokerReferral = { brokerId: string; brokerName: string; sharedProperty: string };

function signingKey() {
  const secret = process.env.TLC_REFERRAL_SIGNING_SECRET;
  return secret && secret.length >= 32 ? new TextEncoder().encode(secret) : null;
}

export async function issueBrokerReferral(referral: BrokerReferral) {
  const key = signingKey();
  if (!key) return null;
  return new SignJWT(referral).setProtectedHeader({ alg: "HS256" }).setIssuer(issuer)
    .setAudience("broker-referral").setIssuedAt().setExpirationTime("90d").sign(key);
}

export async function readBrokerReferral(token: unknown): Promise<BrokerReferral | null> {
  const key = signingKey();
  if (!key || typeof token !== "string" || token.length > 1000 || !tokenPattern.test(token)) return null;
  try {
    const { payload } = await jwtVerify(token, key, { issuer, audience: "broker-referral", algorithms: ["HS256"] });
    const { brokerId, brokerName, sharedProperty } = payload;
    if (typeof brokerId !== "string" || !referralIdPattern.test(brokerId) ||
        typeof brokerName !== "string" || !brokerName || brokerName.length > 120 ||
        typeof sharedProperty !== "string" || !unitCodePattern.test(sharedProperty)) return null;
    return { brokerId, brokerName, sharedProperty };
  } catch {
    return null;
  }
}

export async function collectBrokerReferrals(input: unknown) {
  const tokens = Array.isArray(input) ? input.slice(0, 5) : [];
  const referrals = new Map<string, BrokerReferral>();
  for (const token of tokens) {
    const referral = await readBrokerReferral(token);
    if (referral && !referrals.has(referral.brokerId)) referrals.set(referral.brokerId, referral);
  }
  return Array.from(referrals.values());
}
