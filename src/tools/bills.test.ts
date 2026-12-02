import { describe, it, expect, vi } from "vitest";
import type { FreeAgentApiClient } from "../services/api-client.js";
import { createBill, updateBill } from "./bills.js";

vi.mock("../services/attachment-payload.js", () => ({
  buildAttachmentPayload: vi.fn(async (attachment: { data?: string; file_name?: string }) => ({
    data: attachment.data ?? "YQ==",
    file_name: attachment.file_name ?? "invoice.pdf",
    content_type: "application/pdf",
  })),
}));

vi.mock("../services/attachment-staging.js", () => ({
  cleanupStagedAttachment: vi.fn(async () => undefined),
}));

function makeClient(handlers: {
  post?: (path: string, body?: unknown) => unknown;
  put?: (path: string, body?: unknown) => unknown;
}): FreeAgentApiClient {
  return {
    post: vi.fn(async (path: string, body?: unknown) => ({
      data: handlers.post?.(path, body),
      headers: {},
    })),
    put: vi.fn(async (path: string, body?: unknown) => ({
      data: handlers.put?.(path, body),
      headers: {},
    })),
  } as unknown as FreeAgentApiClient;
}

const billResponse = {
  bill: {
    url: "https://api.freeagent.com/v2/bills/42",
    contact: "https://api.freeagent.com/v2/contacts/1",
    dated_on: "2026-03-01",
    currency: "GBP",
    total_value: "120.00",
    reference: "SUP-1",
  },
};

describe("createBill", () => {
  it("sends total_value and percentage sales_tax_rate (converting 0.20 → 20)", async () => {
    const client = makeClient({ post: () => billResponse });

    const result = await createBill(client, {
      contact: "1",
      dated_on: "2026-03-01",
      bill_items: [
        {
          category: "https://api.freeagent.com/v2/categories/285",
          description: "Hosting",
          total_value: "120.00",
          sales_tax_rate: "0.20",
        },
      ],
    });

    expect(client.post).toHaveBeenCalledWith("/bills", {
      bill: expect.objectContaining({
        bill_items: [
          {
            category: "https://api.freeagent.com/v2/categories/285",
            description: "Hosting",
            total_value: "120.00",
            sales_tax_rate: "20",
          },
        ],
      }),
    });
    expect(result).toContain("Created bill 42");
    expect(result).toContain("120.00");
  });

  it("accepts total_value_ex_tax and attaches a file", async () => {
    const client = makeClient({ post: () => billResponse });

    const result = await createBill(client, {
      contact: "1",
      dated_on: "2026-03-01",
      bill_items: [
        {
          category: "285",
          total_value_ex_tax: "100.00",
          sales_tax_rate: "20",
        },
      ],
      attachment: {
        data: "YQ==",
        file_name: "invoice.pdf",
        content_type: "application/pdf",
      },
    });

    expect(client.post).toHaveBeenCalledWith("/bills", {
      bill: expect.objectContaining({
        bill_items: [
          {
            category: "285",
            total_value_ex_tax: "100.00",
            sales_tax_rate: "20",
          },
        ],
        attachment: {
          data: "YQ==",
          file_name: "invoice.pdf",
          content_type: "application/pdf",
        },
      }),
    });
    expect(result).toContain("with attachment (invoice.pdf)");
  });

  it("rejects items without total_value or total_value_ex_tax", async () => {
    const client = makeClient({ post: () => billResponse });
    await expect(
      createBill(client, {
        contact: "1",
        dated_on: "2026-03-01",
        bill_items: [{ category: "285", description: "Missing amount" }],
      })
    ).rejects.toThrow(/total_value/);
  });
});

describe("updateBill", () => {
  it("includes bill item url when updating a line", async () => {
    const client = makeClient({ put: () => billResponse });

    await updateBill(client, {
      bill_id: "42",
      bill_items: [
        {
          url: "https://api.freeagent.com/v2/bill_items/9",
          total_value: "150.00",
          sales_tax_rate: "0.20",
        },
      ],
    });

    expect(client.put).toHaveBeenCalledWith("/bills/42", {
      bill: {
        bill_items: [
          {
            url: "https://api.freeagent.com/v2/bill_items/9",
            total_value: "150.00",
            sales_tax_rate: "20",
          },
        ],
      },
    });
  });

  it("supports deleting a line via _destroy and attaching a file", async () => {
    const client = makeClient({ put: () => billResponse });

    const result = await updateBill(client, {
      bill_id: "42",
      bill_items: [
        {
          url: "https://api.freeagent.com/v2/bill_items/9",
          _destroy: true,
        },
        {
          url: "",
          category: "285",
          total_value: "200.00",
        },
      ],
      attachment: {
        upload_id: "staged-token",
        file_name: "receipt.pdf",
      },
    });

    expect(client.put).toHaveBeenCalledWith("/bills/42", {
      bill: expect.objectContaining({
        bill_items: [
          {
            url: "https://api.freeagent.com/v2/bill_items/9",
            _destroy: 1,
          },
          {
            url: "",
            category: "285",
            total_value: "200.00",
          },
        ],
        attachment: expect.objectContaining({
          file_name: "receipt.pdf",
        }),
      }),
    });
    expect(result).toContain("with attachment");
  });
});
