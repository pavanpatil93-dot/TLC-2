import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { hasPermission, privateNoStore, resolveVerifiedPrincipal, withSubjectTransaction } from "../../../../../lib/server/authorization";
import { submissionStorage } from "../../../../../lib/server/submission-media";
import { mediaLimit, mediaObjectPattern, mediaType, submissionIdPattern, type SubmissionAttachment } from "../../../../../lib/submission-media";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: privateNoStore });
  const account = await resolveVerifiedPrincipal(request);
  if (!account) return reply({ error: "Sign in to access listing attachments." }, 401);
  const input = await request.json().catch(() => null);
  if (input?.submissionId !== undefined) {
    if (!hasPermission(account, "submission:review")) return reply({ error: "TLC review access is required." }, 403);
    if (typeof input.submissionId !== "string" || !submissionIdPattern.test(input.submissionId) ||
        typeof input.object !== "string" || !mediaObjectPattern.test(input.object)) return reply({ error: "Invalid attachment." }, 422);
    try {
      const row = await withSubjectTransaction(account.subject, async db => (await db.query<{
        submitted_by: string; request_id: string; attachments: SubmissionAttachment[];
      }>("SELECT submitted_by, proposed_values->>'requestId' AS request_id, proposed_values->'attachments' AS attachments FROM tlc.property_submissions WHERE id=$1", [input.submissionId])).rows[0]);
      const attachment = row?.attachments?.find(item => item.object === input.object);
      if (!attachment || !submissionIdPattern.test(row.request_id)) return reply({ error: "Attachment not found." }, 404);
      const path = [row.submitted_by, row.request_id, attachment.object].join("/");
      const { data, error } = await submissionStorage().createSignedUrl(path, 60, { download: attachment.name });
      if (error) throw error;
      return reply({ url: data.signedUrl });
    } catch { return reply({ error: "The private attachment could not be opened." }, 503); }
  }
  if (!hasPermission(account, "submission:create")) return reply({ error: "Listing submission access is required." }, 403);
  if (typeof input?.requestId !== "string" || !submissionIdPattern.test(input.requestId) ||
      !Array.isArray(input.files) || !input.files.length || input.files.length > mediaLimit) return reply({ error: "Choose up to 15 files for this property." }, 422);
  const files: { extension: string }[] = [];
  for (const file of input.files) {
    const type = mediaType(file?.mime);
    if (!type || !Number.isInteger(file.size) || file.size < 1 || file.size > type.limit) return reply({ error: "An attachment has an unsupported type or exceeds its size limit." }, 422);
    files.push(type);
  }
  try {
    const storage = submissionStorage();
    const folder = account.accountId + "/" + input.requestId;
    const uploads = await Promise.all(files.map(async ({ extension }) => {
      const object = randomUUID() + "." + extension;
      const path = folder + "/" + object;
      const { data, error } = await storage.createSignedUploadUrl(path);
      if (error) throw error;
      return { object, path, token: data.token };
    }));
    return reply({ uploads });
  } catch { return reply({ error: "Private uploads are temporarily unavailable." }, 503); }
}
