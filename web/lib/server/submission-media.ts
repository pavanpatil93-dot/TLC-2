import "server-only";
import { createClient } from "@supabase/supabase-js";
import { mediaLimit, mediaObjectPattern, mediaType, submissionMediaBucket, type SubmissionAttachment } from "../submission-media";

export function submissionStorage() {
  const url = process.env.NEXT_PUBLIC_TLC_SUPABASE_URL;
  const key = process.env.TLC_SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Private attachment storage is not configured.");
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } }).storage.from(submissionMediaBucket);
}

export async function verifyAttachments(raw: unknown, folder: string): Promise<SubmissionAttachment[]> {
  if (raw == null || (Array.isArray(raw) && !raw.length)) return [];
  if (!Array.isArray(raw) || raw.length > mediaLimit) throw new Error("Select up to 15 attachments.");
  const { data, error } = await submissionStorage().list(folder, { limit: 100 });
  if (error) throw new Error("Private uploads could not be checked. Try again.");
  const seen = new Set<string>();
  return raw.map(item => {
    const object = item?.object;
    if (typeof object !== "string" || !mediaObjectPattern.test(object) || seen.has(object)) throw new Error("Select valid, distinct attachments.");
    seen.add(object);
    const uploaded = data.find(file => file.name === object);
    const mime = uploaded?.metadata?.mimetype;
    const size = uploaded?.metadata?.size;
    const type = mediaType(mime);
    if (typeof mime !== "string" || !type || !object.endsWith("." + type.extension) || typeof size !== "number" || size < 1 || size > type.limit) {
      throw new Error("An attachment is missing or exceeds its file-type limit.");
    }
    const name = typeof item.name === "string" ? item.name.replace(/[\x00-\x1f\x7f/\\]/g, "_").trim().slice(0, 180) : "";
    return { object, mime, name: name || object };
  });
}
