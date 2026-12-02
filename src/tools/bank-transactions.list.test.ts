import { describe, it, expect, vi, beforeEach } from "vitest";
import { listBankTransactionExplanations } from "./bank-transactions.js";
import type { FreeAgentApiClient } from "../services/api-client.js";
import { ResponseFormat } from "../constants.js";

describe("listBankTransactionExplanations change detection", () => {
  let get: ReturnType<typeof vi.fn>;
  let client: FreeAgentApiClient;

  beforeEach(() => {
    get = vi.fn();
    client = {
      get,
      parsePaginationHeaders: () => ({ totalCount: 2, hasMore: false })
    } as unknown as FreeAgentApiClient;
  });

  it("passes updated_since through and returns newest-first with watch fields", async () => {
    get.mockResolvedValueOnce({
      data: {
        bank_transaction_explanations: [
          {
            url: "https://api.freeagent.com/v2/bank_transaction_explanations/1",
            bank_transaction: "https://api.freeagent.com/v2/bank_transactions/1",
            bank_account: "https://api.freeagent.com/v2/bank_accounts/monzo",
            dated_on: "2019-01-01",
            gross_value: "-1.00",
            description: "Old",
            updated_at: "2019-01-02T00:00:00.000Z",
            attachments: []
          },
          {
            url: "https://api.freeagent.com/v2/bank_transaction_explanations/2",
            bank_transaction: "https://api.freeagent.com/v2/bank_transactions/2",
            bank_account: "https://api.freeagent.com/v2/bank_accounts/starling",
            dated_on: "2026-12-01",
            gross_value: "-2.00",
            description: "Recent",
            receipt_reference: "R-9",
            updated_at: "2026-12-02T05:00:00.000Z",
            marked_for_review: true,
            attachments: [{ url: "https://api.freeagent.com/v2/attachments/9" }]
          }
        ]
      },
      headers: {}
    });

    const result = await listBankTransactionExplanations(client, {
      page: 1,
      per_page: 25,
      updated_since: "2026-12-02T06:00:00Z",
      response_format: ResponseFormat.JSON
    });

    expect(get).toHaveBeenCalledWith("/bank_transaction_explanations", {
      page: "1",
      per_page: "25",
      updated_since: "2026-12-02T06:00:00Z"
    });

    const parsed = JSON.parse(result) as {
      explanations: Array<{
        url: string;
        updated_at?: string;
        receipt_reference: string;
        bank_account: string;
        bank_transaction_description: string;
        has_attachment: boolean;
      }>;
      filters: { updated_since: string | null; sort: string | null };
      watch: { suggested_next_updated_since: string | null; row_count: number };
    };

    expect(parsed.filters.updated_since).toBe("2026-12-02T06:00:00Z");
    expect(parsed.filters.sort).toBe("-updated_at");
    expect(parsed.explanations.map((e) => e.url)).toEqual([
      "https://api.freeagent.com/v2/bank_transaction_explanations/2",
      "https://api.freeagent.com/v2/bank_transaction_explanations/1"
    ]);
    expect(parsed.explanations[0]?.receipt_reference).toBe("R-9");
    expect(parsed.explanations[1]?.receipt_reference).toBe("");
    expect(parsed.explanations[0]?.bank_account).toContain("starling");
    expect(parsed.explanations[0]?.updated_at).toBe("2026-12-02T05:00:00.000Z");
    expect(parsed.explanations[0]?.has_attachment).toBe(true);
    expect(parsed.explanations[0]?.bank_transaction_description).toBe("");
    expect(parsed.watch.suggested_next_updated_since).toBe("2026-12-02T05:00:00.000Z");
    expect(parsed.watch.row_count).toBe(2);
  });

  it("computes updated_since from days_back", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-16T12:00:00.000Z"));
    get.mockResolvedValueOnce({
      data: { bank_transaction_explanations: [] },
      headers: {}
    });

    await listBankTransactionExplanations(client, {
      page: 1,
      per_page: 25,
      days_back: 14,
      response_format: ResponseFormat.JSON
    });

    expect(get).toHaveBeenCalledWith(
      "/bank_transaction_explanations",
      expect.objectContaining({ updated_since: "2026-12-02T12:00:00.000Z" })
    );
    vi.useRealTimers();
  });

  it("hydrates bank_transaction_description when include_bank_transaction is true", async () => {
    get
      .mockResolvedValueOnce({
        data: {
          bank_transaction_explanations: [
            {
              url: "https://api.freeagent.com/v2/bank_transaction_explanations/1",
              bank_transaction: "https://api.freeagent.com/v2/bank_transactions/55",
              bank_account: "https://api.freeagent.com/v2/bank_accounts/1",
              dated_on: "2026-12-01",
              gross_value: "-3.00",
              description: "Explained as travel",
              updated_at: "2026-12-02T01:00:00.000Z",
              attachments: []
            }
          ]
        },
        headers: {}
      })
      .mockResolvedValueOnce({
        data: {
          bank_transaction: {
            url: "https://api.freeagent.com/v2/bank_transactions/55",
            bank_account: "https://api.freeagent.com/v2/bank_accounts/1",
            dated_on: "2026-12-01",
            gross_value: "-3.00",
            description: "TFL TRAVEL CHARGE LONDON"
          }
        }
      });

    const result = await listBankTransactionExplanations(client, {
      page: 1,
      per_page: 25,
      include_bank_transaction: true,
      response_format: ResponseFormat.JSON
    });

    const parsed = JSON.parse(result) as {
      explanations: Array<{ bank_transaction_description: string; bank_account: string }>;
    };
    expect(parsed.explanations[0]?.bank_transaction_description).toBe("TFL TRAVEL CHARGE LONDON");
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("omits bank_account query param so one watch covers all accounts", async () => {
    get.mockResolvedValueOnce({
      data: { bank_transaction_explanations: [] },
      headers: {}
    });

    await listBankTransactionExplanations(client, {
      page: 1,
      per_page: 100,
      updated_since: "2026-12-01T00:00:00Z",
      response_format: ResponseFormat.JSON
    });

    const query = get.mock.calls[0]?.[1] as Record<string, string>;
    expect(query.bank_account).toBeUndefined();
    expect(query.updated_since).toBe("2026-12-01T00:00:00Z");
  });
});
