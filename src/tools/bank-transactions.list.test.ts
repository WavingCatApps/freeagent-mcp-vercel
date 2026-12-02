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
      parsePaginationHeaders: (
        _headers: Record<string, string | undefined>,
        context?: { page: number; perPage: number; returnedCount?: number }
      ) => {
        if (context && context.returnedCount !== undefined) {
          const total = context.returnedCount;
          // Tests can override via mockImplementation when needed.
          return {
            totalCount: total,
            hasMore: context.page * context.perPage < total,
            nextPage: context.page * context.perPage < total ? context.page + 1 : undefined
          };
        }
        return { totalCount: 2, hasMore: false };
      }
    } as unknown as FreeAgentApiClient;
  });

  it("passes updated_since through for a single bank_account and returns newest-first", async () => {
    get.mockResolvedValueOnce({
      data: {
        bank_transaction_explanations: [
          {
            url: "https://api.freeagent.com/v2/bank_transaction_explanations/1",
            bank_transaction: "https://api.freeagent.com/v2/bank_transactions/1",
            bank_account: "https://api.freeagent.com/v2/bank_accounts/1",
            dated_on: "2019-01-01",
            gross_value: "-1.00",
            description: "Old",
            updated_at: "2019-01-02T00:00:00.000Z",
            attachments: []
          },
          {
            url: "https://api.freeagent.com/v2/bank_transaction_explanations/2",
            bank_transaction: "https://api.freeagent.com/v2/bank_transactions/2",
            bank_account: "https://api.freeagent.com/v2/bank_accounts/1",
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
      headers: { "x-total-count": "2" }
    });

    const result = await listBankTransactionExplanations(client, {
      page: 1,
      per_page: 25,
      bank_account: "702886",
      updated_since: "2026-12-02T06:00:00Z",
      response_format: ResponseFormat.JSON
    });

    expect(get).toHaveBeenCalledWith(
      "/bank_transaction_explanations",
      expect.objectContaining({
        bank_account: "702886",
        updated_since: "2026-12-02T06:00:00Z",
        per_page: "100"
      })
    );

    const parsed = JSON.parse(result) as {
      explanations: Array<{
        url: string;
        updated_at?: string;
        receipt_reference: string;
        bank_account: string;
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
    expect(parsed.watch.suggested_next_updated_since).toBe("2026-12-02T05:00:00.000Z");
  });

  it("single-account newest-first sorts the full change window before paging", async () => {
    // FreeAgent returns oldest-first: 13 rows, oldest first. Page size 10 must
    // still surface the 3 newest on page 1 after local sort.
    const rows = Array.from({ length: 13 }, (_, i) => {
      const n = i + 1;
      const day = String(n).padStart(2, "0");
      return {
        url: `https://api.freeagent.com/v2/bank_transaction_explanations/${n}`,
        bank_transaction: `https://api.freeagent.com/v2/bank_transactions/${n}`,
        bank_account: "https://api.freeagent.com/v2/bank_accounts/1",
        dated_on: `2026-11-${day}`,
        gross_value: "-1.00",
        description: `Row ${n}`,
        updated_at: `2026-11-${day}T12:00:00.000Z`,
        attachments: []
      };
    });

    get.mockResolvedValueOnce({
      data: { bank_transaction_explanations: rows },
      headers: { "x-total-count": "13" }
    });

    const page1 = JSON.parse(
      await listBankTransactionExplanations(client, {
        page: 1,
        per_page: 10,
        bank_account: "1",
        updated_since: "2026-11-01T00:00:00Z",
        response_format: ResponseFormat.JSON
      })
    ) as {
      explanations: Array<{ url: string; updated_at?: string }>;
      pagination: { total_count?: number; has_more: boolean; next_page?: number };
    };

    expect(page1.pagination.total_count).toBe(13);
    expect(page1.pagination.has_more).toBe(true);
    expect(page1.pagination.next_page).toBe(2);
    expect(page1.explanations).toHaveLength(10);
    expect(page1.explanations[0]?.url).toBe(
      "https://api.freeagent.com/v2/bank_transaction_explanations/13"
    );
    expect(page1.explanations[9]?.url).toBe(
      "https://api.freeagent.com/v2/bank_transaction_explanations/4"
    );

    get.mockResolvedValueOnce({
      data: { bank_transaction_explanations: rows },
      headers: { "x-total-count": "13" }
    });

    const page2 = JSON.parse(
      await listBankTransactionExplanations(client, {
        page: 2,
        per_page: 10,
        bank_account: "1",
        updated_since: "2026-11-01T00:00:00Z",
        response_format: ResponseFormat.JSON
      })
    ) as { explanations: Array<{ url: string }> };

    expect(page2.explanations.map((e) => e.url)).toEqual([
      "https://api.freeagent.com/v2/bank_transaction_explanations/3",
      "https://api.freeagent.com/v2/bank_transaction_explanations/2",
      "https://api.freeagent.com/v2/bank_transaction_explanations/1"
    ]);
  });

  it("fans out across accounts when bank_account is omitted and soft-fails one account", async () => {
    get
      .mockResolvedValueOnce({
        data: {
          bank_accounts: [
            { url: "https://api.freeagent.com/v2/bank_accounts/1", name: "Monzo" },
            { url: "https://api.freeagent.com/v2/bank_accounts/2", name: "Virgin" },
            { url: "https://api.freeagent.com/v2/bank_accounts/3", name: "Starling" }
          ]
        },
        headers: {}
      })
      .mockResolvedValueOnce({
        data: {
          bank_transaction_explanations: [
            {
              url: "https://api.freeagent.com/v2/bank_transaction_explanations/10",
              bank_transaction: "https://api.freeagent.com/v2/bank_transactions/10",
              bank_account: "https://api.freeagent.com/v2/bank_accounts/1",
              dated_on: "2026-12-01",
              gross_value: "-1.00",
              updated_at: "2026-12-02T01:00:00.000Z",
              attachments: []
            }
          ]
        },
        headers: { "x-total-count": "1" }
      })
      .mockRejectedValueOnce(new Error("Resource not found"))
      .mockResolvedValueOnce({
        data: {
          bank_transaction_explanations: [
            {
              url: "https://api.freeagent.com/v2/bank_transaction_explanations/30",
              bank_transaction: "https://api.freeagent.com/v2/bank_transactions/30",
              bank_account: "https://api.freeagent.com/v2/bank_accounts/3",
              dated_on: "2026-12-01",
              gross_value: "-3.00",
              updated_at: "2026-12-02T03:00:00.000Z",
              attachments: []
            }
          ]
        },
        headers: { "x-total-count": "1" }
      });

    const result = JSON.parse(
      await listBankTransactionExplanations(client, {
        page: 1,
        per_page: 100,
        updated_since: "2026-12-01T00:00:00Z",
        response_format: ResponseFormat.JSON
      })
    ) as {
      explanations: Array<{ url: string }>;
      filters: { accounts_covered: number | null; bank_account: string | null };
      account_errors?: Array<{ bank_account: string; error: string }>;
      pagination: { total_count?: number; has_more: boolean };
    };

    expect(get.mock.calls[0]?.[0]).toBe("/bank_accounts");
    expect(result.filters.bank_account).toBeNull();
    expect(result.filters.accounts_covered).toBe(3);
    expect(result.explanations.map((e) => e.url)).toEqual([
      "https://api.freeagent.com/v2/bank_transaction_explanations/30",
      "https://api.freeagent.com/v2/bank_transaction_explanations/10"
    ]);
    expect(result.account_errors).toEqual([
      {
        bank_account: "https://api.freeagent.com/v2/bank_accounts/2",
        error: "Resource not found"
      }
    ]);
    expect(result.pagination.total_count).toBe(2);
    expect(result.pagination.has_more).toBe(false);
  });

  it("computes updated_since from days_back for a single account", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-16T12:00:00.000Z"));
    get.mockResolvedValueOnce({
      data: { bank_transaction_explanations: [] },
      headers: {}
    });

    await listBankTransactionExplanations(client, {
      page: 1,
      per_page: 25,
      bank_account: "702886",
      days_back: 14,
      response_format: ResponseFormat.JSON
    });

    expect(get).toHaveBeenCalledWith(
      "/bank_transaction_explanations",
      expect.objectContaining({
        bank_account: "702886",
        updated_since: "2026-12-02T12:00:00.000Z"
      })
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
      bank_account: "1",
      include_bank_transaction: true,
      response_format: ResponseFormat.JSON
    });

    const parsed = JSON.parse(result) as {
      explanations: Array<{ bank_transaction_description: string; bank_account: string }>;
    };
    expect(parsed.explanations[0]?.bank_transaction_description).toBe("TFL TRAVEL CHARGE LONDON");
    expect(get).toHaveBeenCalledTimes(2);
  });
});
