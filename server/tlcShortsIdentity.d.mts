export type RecognizedShortIdentity = {
  status: 'recognized';
  provider: 'youtube' | 'instagram' | 'facebook';
  contentId: string;
  identityKey: string;
  canonicalUrl: string;
};

export type RejectedShortIdentity = {
  status: 'unresolved' | 'unsupported' | 'invalid';
  reason?: string;
};

export function parseShortUrl(input: unknown): RecognizedShortIdentity | RejectedShortIdentity;
