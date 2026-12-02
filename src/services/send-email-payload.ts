/**
 * Build FreeAgent send_email request hashes, resolving optional attachments
 * via the shared staging helpers (path / upload_id / data).
 */

import { buildAttachmentPayload, type AttachmentInput } from "./attachment-payload.js";
import { cleanupStagedAttachment } from "./attachment-staging.js";

export interface SendEmailFields {
  to?: string;
  cc?: string;
  subject?: string;
  body?: string;
  from?: string;
  attachments?: AttachmentInput[];
  /** Invoice-only FreeAgent flag — omit for estimates / credit notes. */
  attach_expense_receipts?: boolean;
}

export interface BuiltSendEmail {
  email: Record<string, unknown>;
  stagedUploadIds: string[];
}

export async function buildSendEmailHash(params: SendEmailFields): Promise<BuiltSendEmail> {
  const email: Record<string, unknown> = {};
  if (params.to) email.to = params.to;
  if (params.cc) email.cc = params.cc;
  if (params.subject) email.subject = params.subject;
  if (params.body) email.body = params.body;
  if (params.from) email.from = params.from;
  if (params.attach_expense_receipts !== undefined) {
    email.attach_expense_receipts = params.attach_expense_receipts;
  }

  const stagedUploadIds: string[] = [];
  if (params.attachments && params.attachments.length > 0) {
    const attachments: Array<{ file_name: string; content_type: string; data: string }> = [];
    for (const attachment of params.attachments) {
      if (attachment.upload_id) {
        stagedUploadIds.push(attachment.upload_id);
      }
      const payload = await buildAttachmentPayload(attachment);
      attachments.push({
        file_name: payload.file_name,
        content_type: payload.content_type,
        data: payload.data,
      });
    }
    email.attachments = attachments;
  }

  return { email, stagedUploadIds };
}

export async function cleanupStagedEmailAttachments(uploadIds: string[]): Promise<void> {
  for (const uploadId of uploadIds) {
    await cleanupStagedAttachment(uploadId);
  }
}
