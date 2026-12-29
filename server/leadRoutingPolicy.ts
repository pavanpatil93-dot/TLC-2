export const TLC_ADMIN_WHATSAPP_DIGITS = '919766880099';
export const TLC_ADMIN_RECIPIENT_LABEL = 'The Leasing Company (Pawan)';

export type LeadSourceKind = 'broker' | 'owner' | 'developer_project' | 'unknown';
export type LeadRoutingLane = 'broker_with_admin_copy' | 'tlc_admin_only';
export type LeadPrimaryRecipient = 'listing_broker' | 'tlc_admin' | 'developer_salesperson';

export interface LeadRoutingInput {
  sourceType?: string | null;
  listingRole?: string | null;
  isProjectInquiry?: boolean | null;
  listingBrokerPhone?: string | null;
  listingBrokerName?: string | null;
  developerSalespersonPhone?: string | null;
  explicitDeveloperDirectRoutingEnabled?: boolean | null;
}

export interface LeadRoutingDecision {
  lane: LeadRoutingLane;
  sourceKind: LeadSourceKind;
  primaryRecipient: LeadPrimaryRecipient;
  whatsappDigits: string;
  recipientLabel: string;
  adminCopyLogged: true;
  exposeOwnerDetails: false;
  bypassDeveloperBlocked: boolean;
}

function normalizeTenDigitIndian(raw?: string | null): string {
  const digits = String(raw || '').replace(/\D/g, '');
  const ten = digits.length >= 10 ? digits.slice(-10) : digits;
  return /^[6-9]\d{9}$/.test(ten) ? ten : '';
}

export function classifyLeadSourceKind(input: {
  sourceType?: string | null;
  listingRole?: string | null;
  isProjectInquiry?: boolean | null;
}): LeadSourceKind {
  if (input.isProjectInquiry === true) {
    return 'developer_project';
  }
  const combined = `${input.sourceType || ''} ${input.listingRole || ''}`.trim().toLowerCase();
  if (!combined) return 'unknown';
  if (/\b(developer|builder|project|salesperson|promoter)\b/.test(combined)) {
    return 'developer_project';
  }
  if (/\b(broker|cp|channel\s*partner|agent|realtor)\b/.test(combined)) {
    return 'broker';
  }
  if (/\b(owner|landlord|lessor|direct\s*owner|self)\b/.test(combined)) {
    return 'owner';
  }
  return 'unknown';
}

/**
 * Enforces TLC's strict 3-lane commercial lead routing policy:
 * 1. Broker-submitted listings (`source/role = broker`):
 *    Route public inquiries to the listing broker while ALWAYS logging an admin copy in `public.tlc_leads`.
 * 2. Owner/Landlord listings (`source/role = owner`):
 *    Route 100% of inquiries strictly to The Leasing Company admin (Pawan) ONLY.
 *    NEVER expose owner phone numbers, emails, or exact internal unit numbers publicly.
 * 3. Developer/Builder projects:
 *    Route 100% of project inquiries strictly to The Leasing Company admin (Pawan) ONLY
 *    (do NOT bypass TLC directly to the builder salesperson unless explicitly enabled).
 */
export function resolveLeadRoutingDecision(input: LeadRoutingInput): LeadRoutingDecision {
  const sourceKind = classifyLeadSourceKind(input);

  // Lane 1: Broker-submitted listing -> route to listing broker + mandatory admin copy
  if (sourceKind === 'broker') {
    const brokerTen = normalizeTenDigitIndian(input.listingBrokerPhone);
    if (brokerTen) {
      return {
        lane: 'broker_with_admin_copy',
        sourceKind: 'broker',
        primaryRecipient: 'listing_broker',
        whatsappDigits: `91${brokerTen}`,
        recipientLabel: input.listingBrokerName?.trim() || 'Listing Broker',
        adminCopyLogged: true,
        exposeOwnerDetails: false,
        bypassDeveloperBlocked: false,
      };
    }
    // No valid broker phone available -> safely fall back to TLC Admin
    return {
      lane: 'tlc_admin_only',
      sourceKind: 'broker',
      primaryRecipient: 'tlc_admin',
      whatsappDigits: TLC_ADMIN_WHATSAPP_DIGITS,
      recipientLabel: TLC_ADMIN_RECIPIENT_LABEL,
      adminCopyLogged: true,
      exposeOwnerDetails: false,
      bypassDeveloperBlocked: false,
    };
  }

  // Lane 2: Owner / Landlord listing -> strictly 100% TLC Admin (Pawan) ONLY
  if (sourceKind === 'owner') {
    return {
      lane: 'tlc_admin_only',
      sourceKind: 'owner',
      primaryRecipient: 'tlc_admin',
      whatsappDigits: TLC_ADMIN_WHATSAPP_DIGITS,
      recipientLabel: TLC_ADMIN_RECIPIENT_LABEL,
      adminCopyLogged: true,
      exposeOwnerDetails: false,
      bypassDeveloperBlocked: false,
    };
  }

  // Lane 3: Developer / Builder project -> strictly TLC Admin (Pawan) unless explicitly enabled
  if (sourceKind === 'developer_project') {
    const devTen = normalizeTenDigitIndian(input.developerSalespersonPhone);
    if (input.explicitDeveloperDirectRoutingEnabled === true && devTen) {
      return {
        lane: 'broker_with_admin_copy',
        sourceKind: 'developer_project',
        primaryRecipient: 'developer_salesperson',
        whatsappDigits: `91${devTen}`,
        recipientLabel: 'Authorized Developer Representative',
        adminCopyLogged: true,
        exposeOwnerDetails: false,
        bypassDeveloperBlocked: false,
      };
    }
    return {
      lane: 'tlc_admin_only',
      sourceKind: 'developer_project',
      primaryRecipient: 'tlc_admin',
      whatsappDigits: TLC_ADMIN_WHATSAPP_DIGITS,
      recipientLabel: TLC_ADMIN_RECIPIENT_LABEL,
      adminCopyLogged: true,
      exposeOwnerDetails: false,
      bypassDeveloperBlocked: true,
    };
  }

  // Default fail-closed: TLC Admin (Pawan) ONLY
  return {
    lane: 'tlc_admin_only',
    sourceKind: 'unknown',
    primaryRecipient: 'tlc_admin',
    whatsappDigits: TLC_ADMIN_WHATSAPP_DIGITS,
    recipientLabel: TLC_ADMIN_RECIPIENT_LABEL,
    adminCopyLogged: true,
    exposeOwnerDetails: false,
    bypassDeveloperBlocked: false,
  };
}
