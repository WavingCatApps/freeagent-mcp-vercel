import { describe, it, expect, vi, beforeEach } from "vitest";
import type { FreeAgentApiClient } from "../services/api-client.js";
import { sendInvoiceEmail } from "./invoices.js";
import { sendEstimateEmail } from "./estimates.js";
import { sendCreditNoteEmail } from "./credit-notes.js";

const { buildAttachmentPayload, cleanupStagedAttachment } = vi.hoisted(() => ({
  buildAttachmentPayload: vi.fn(async (attachment: {
    data?: string;
    file_name?: string;
    content_type?: string;
    upload_id?: string;
  }) => ({
    data: attachment.data ?? "Y3N2",
    file_name: attachment.file_name ?? "testFile.csv",
    content_type: attachment.content_type ?? "text/csv",
  })),
  cleanupStagedAttachment: vi.fn(async () => undefined),
}));

vi.mock("../services/attachment-payload.js", () => ({
  buildAttachmentPayload,
}));

vi.mock("../services/attachment-staging.js", () => ({
  cleanupStagedAttachment,
}));

function makeClient(): { client: FreeAgentApiClient; calls: { path: string; body?: unknown }[] } {
  const calls: { path: string; body?: unknown }[] = [];
  const client = {
    post: vi.fn(async (path: string, body?: unknown) => {
      calls.push({ path, body });
      return { data: {}, headers: {} };
    }),
  } as unknown as FreeAgentApiClient;
  return { client, calls };
}

const email = {
  to: "customer@example.com",
  from: "Jane Doe <jane@example.com>",
  subject: "Invoice 990",
  body: "Hi",
};

const csvAttachment = {
  data: "Y3N2",
  file_name: "testFile.csv",
  content_type: "text/csv",
};

// FreeAgent's endpoint is POST /v2/<resource>/:id/send_email; /emails returns 404.
describe("send email tools", () => {
  beforeEach(() => {
    buildAttachmentPayload.mockClear();
    cleanupStagedAttachment.mockClear();
  });

  it("posts an invoice email to /invoices/:id/send_email", async () => {
    const { client, calls } = makeClient();
    await sendInvoiceEmail(client, { invoice_id: "https://api.freeagent.com/v2/invoices/990", ...email });
    expect(calls).toEqual([{ path: "/invoices/990/send_email", body: { invoice: { email } } }]);
  });

  it("posts an estimate email to /estimates/:id/send_email", async () => {
    const { client, calls } = makeClient();
    await sendEstimateEmail(client, { estimate_id: "12", ...email });
    expect(calls).toEqual([{ path: "/estimates/12/send_email", body: { estimate: { email } } }]);
  });

  it("posts a credit note email to /credit_notes/:id/send_email", async () => {
    const { client, calls } = makeClient();
    await sendCreditNoteEmail(client, { credit_note_id: "34", ...email });
    expect(calls).toEqual([{ path: "/credit_notes/34/send_email", body: { credit_note: { email } } }]);
  });

  it("includes attachments and attach_expense_receipts on invoice emails", async () => {
    const { client, calls } = makeClient();
    await sendInvoiceEmail(client, {
      invoice_id: "990",
      ...email,
      attachments: [csvAttachment],
      attach_expense_receipts: true,
    });

    expect(buildAttachmentPayload).toHaveBeenCalledWith(csvAttachment);
    expect(calls).toEqual([{
      path: "/invoices/990/send_email",
      body: {
        invoice: {
          email: {
            ...email,
            attach_expense_receipts: true,
            attachments: [{
              data: "Y3N2",
              file_name: "testFile.csv",
              content_type: "text/csv",
            }],
          },
        },
      },
    }]);
    expect(cleanupStagedAttachment).not.toHaveBeenCalled();
  });

  it("includes attachments on estimate and credit note emails", async () => {
    const estimate = makeClient();
    await sendEstimateEmail(estimate.client, {
      estimate_id: "12",
      ...email,
      attachments: [csvAttachment],
    });
    expect(estimate.calls[0]?.body).toEqual({
      estimate: {
        email: {
          ...email,
          attachments: [{
            data: "Y3N2",
            file_name: "testFile.csv",
            content_type: "text/csv",
          }],
        },
      },
    });

    const creditNote = makeClient();
    await sendCreditNoteEmail(creditNote.client, {
      credit_note_id: "34",
      ...email,
      attachments: [csvAttachment],
    });
    expect(creditNote.calls[0]?.body).toEqual({
      credit_note: {
        email: {
          ...email,
          attachments: [{
            data: "Y3N2",
            file_name: "testFile.csv",
            content_type: "text/csv",
          }],
        },
      },
    });
  });

  it("cleans up staged upload_ids after a successful send", async () => {
    const { client } = makeClient();
    await sendInvoiceEmail(client, {
      invoice_id: "990",
      ...email,
      attachments: [
        { upload_id: "upload-a", file_name: "a.pdf", content_type: "application/pdf" },
        { upload_id: "upload-b", file_name: "b.csv", content_type: "text/csv" },
      ],
    });
    expect(cleanupStagedAttachment).toHaveBeenCalledTimes(2);
    expect(cleanupStagedAttachment).toHaveBeenNthCalledWith(1, "upload-a");
    expect(cleanupStagedAttachment).toHaveBeenNthCalledWith(2, "upload-b");
  });

  it("does not clean up staged uploads when the send fails", async () => {
    const client = {
      post: vi.fn(async () => {
        throw new Error("FreeAgent unavailable");
      }),
    } as unknown as FreeAgentApiClient;

    await expect(
      sendInvoiceEmail(client, {
        invoice_id: "990",
        ...email,
        attachments: [{ upload_id: "keep-me" }],
      })
    ).rejects.toThrow("FreeAgent unavailable");

    expect(cleanupStagedAttachment).not.toHaveBeenCalled();
  });
});
