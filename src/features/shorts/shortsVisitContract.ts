export type ShortsVisitCommand=Readonly<{shortId:string;association:Readonly<{type:'property'|'project';publicRef:string}>;requestKey:string;contactConsent:true}>;
export type ShortsVisitReceipt=Readonly<{receiptId:string;status:'accepted'|'replayed'}>;
export type ShortsConversionError=Readonly<{error:'not-found'|'method-not-allowed'|'request-too-large'|'invalid-request'|'authentication-required'|'request-forbidden'|'visit-not-available'|'conversion-unavailable'}>;
// Shared wire contract only. Web uses authenticated cookie + session-bound CSRF;
// Android uses verified bearer, no cookies or browser-origin headers. No account IDs.
export const shortsVisitPath='/api/shorts/conversion/visit' as const;
