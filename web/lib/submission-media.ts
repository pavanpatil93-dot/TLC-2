export const submissionMediaBucket = "tlc-submission-media";
export const submissionIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const mediaLimit = 15;
const mb = 1024 * 1024;
export const mediaTypes: Record<string, { extension: string; limit: number }> = {
  "image/jpeg": { extension: "jpg", limit: 10 * mb },
  "image/png": { extension: "png", limit: 10 * mb },
  "image/webp": { extension: "webp", limit: 10 * mb },
  "image/heic": { extension: "heic", limit: 10 * mb },
  "video/mp4": { extension: "mp4", limit: 50 * mb },
  "video/quicktime": { extension: "mov", limit: 50 * mb },
  "application/pdf": { extension: "pdf", limit: 20 * mb }
};
export function mediaType(mime: unknown) {
  return typeof mime === "string" && Object.hasOwn(mediaTypes, mime) ? mediaTypes[mime] : undefined;
}
export const mediaObjectPattern = /^[0-9a-f-]{36}\.(jpg|png|webp|heic|mp4|mov|pdf)$/i;
export type SubmissionAttachment = { object: string; name: string; mime: string };
