import { describe, it, expect, vi, beforeEach } from "vitest";
import { listInvoices } from "./invoices.js";
import { listExpenses } from "./expenses.js";
import { listContacts } from "./contacts.js";
import { listBills } from "./bills.js";
import { listEstimates } from "./estimates.js";
import { listTimeslips } from "./timeslips.js";
import { listBankTransactions } from "./bank-accounts.js";
import type { FreeAgentApiClient } from "../services/api-client.js";
import { ResponseFormat } from "../constants.js";

function makeClient(getImpl: ReturnType<typeof vi.fn>) {
  return {
    get: getImpl,
    parsePaginationHeaders: () => ({ totalCount: 1, hasMore: false })
  } as unknown as FreeAgentApiClient;
}

describe("change-detection list tools", () => {
  let get: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    get = vi.fn();
  });

  it("listInvoices passes updated_since and defaults sort to -updated_at", async () => {
    get.mockResolvedValueOnce({
      data: {
        invoices: [
          {
            url: "https://api.freeagent.com/v2/invoices/1",
            updated_at: "2026-12-02T01:00:00.000Z"
          }
        ]
      },
      headers: {}
    });

    const result = JSON.parse(
      await listInvoices(makeClient(get), {
        page: 1,
        per_page: 25,
        updated_since: "2026-12-01T00:00:00Z",
        response_format: ResponseFormat.JSON
      })
    ) as {
      filters: { updated_since: string; sort: string };
      watch: { suggested_next_updated_since: string; row_count: number };
    };

    expect(get).toHaveBeenCalledWith(
      "/invoices",
      expect.objectContaining({
        updated_since: "2026-12-01T00:00:00Z",
        sort: "-updated_at"
      })
    );
    expect(result.filters.sort).toBe("-updated_at");
    expect(result.watch.suggested_next_updated_since).toBe("2026-12-02T01:00:00.000Z");
    expect(result.watch.row_count).toBe(1);
  });

  it("listExpenses passes updated_since and sorts newest first client-side", async () => {
    get.mockResolvedValueOnce({
      data: {
        expenses: [
          {
            url: "https://api.freeagent.com/v2/expenses/1",
            dated_on: "2020-01-01",
            gross_value: "1.00",
            updated_at: "2020-01-02T00:00:00.000Z"
          },
          {
            url: "https://api.freeagent.com/v2/expenses/2",
            dated_on: "2026-12-01",
            gross_value: "2.00",
            updated_at: "2026-12-02T00:00:00.000Z"
          }
        ]
      },
      headers: {}
    });

    const result = JSON.parse(
      await listExpenses(makeClient(get), {
        page: 1,
        per_page: 25,
        updated_since: "2026-11-01T00:00:00Z",
        response_format: ResponseFormat.JSON
      })
    ) as { expenses: Array<{ url: string }>; watch: { row_count: number } };

    expect(get.mock.calls[0]?.[1]).toEqual(
      expect.objectContaining({ updated_since: "2026-11-01T00:00:00Z" })
    );
    expect(result.expenses.map((e) => e.url)).toEqual([
      "https://api.freeagent.com/v2/expenses/2",
      "https://api.freeagent.com/v2/expenses/1"
    ]);
    expect(result.watch.row_count).toBe(2);
  });

  it("listContacts / listBills / listEstimates pass updated_since", async () => {
    get
      .mockResolvedValueOnce({ data: { contacts: [] }, headers: {} })
      .mockResolvedValueOnce({ data: { bills: [] }, headers: {} })
      .mockResolvedValueOnce({ data: { estimates: [] }, headers: {} });

    const client = makeClient(get);
    await listContacts(client, {
      page: 1,
      per_page: 25,
      updated_since: "2026-12-01T00:00:00Z",
      response_format: ResponseFormat.JSON
    });
    await listBills(client, {
      page: 1,
      per_page: 25,
      updated_since: "2026-12-01T00:00:00Z",
      response_format: ResponseFormat.JSON
    });
    await listEstimates(client, {
      page: 1,
      per_page: 25,
      updated_since: "2026-12-01T00:00:00Z",
      response_format: ResponseFormat.JSON
    });

    expect(get.mock.calls[0]?.[0]).toBe("/contacts");
    expect(get.mock.calls[0]?.[1]).toEqual(
      expect.objectContaining({ updated_since: "2026-12-01T00:00:00Z", sort: "-updated_at" })
    );
    expect(get.mock.calls[1]?.[0]).toBe("/bills");
    expect(get.mock.calls[1]?.[1]).toEqual(
      expect.objectContaining({ updated_since: "2026-12-01T00:00:00Z", sort: "-updated_at" })
    );
    expect(get.mock.calls[2]?.[0]).toBe("/estimates");
    expect(get.mock.calls[2]?.[1]).toEqual(
      expect.objectContaining({ updated_since: "2026-12-01T00:00:00Z", sort: "-updated_at" })
    );
  });

  it("listTimeslips includes updated_at on rows", async () => {
    get.mockResolvedValueOnce({
      data: {
        timeslips: [
          {
            url: "https://api.freeagent.com/v2/timeslips/1",
            user: "u",
            project: "p",
            task: "t",
            dated_on: "2026-12-01",
            hours: "1.0",
            updated_at: "2026-12-02T03:00:00.000Z"
          }
        ]
      },
      headers: {}
    });

    const result = JSON.parse(
      await listTimeslips(makeClient(get), {
        page: 1,
        per_page: 25,
        days_back: 7,
        response_format: ResponseFormat.JSON
      })
    ) as {
      timeslips: Array<{ updated_at?: string }>;
      filters: { updated_since: string | null };
    };

    expect(result.timeslips[0]?.updated_at).toBe("2026-12-02T03:00:00.000Z");
    expect(result.filters.updated_since).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("listBankTransactions fans out across accounts when bank_account is omitted", async () => {
    get
      .mockResolvedValueOnce({
        data: {
          bank_accounts: [
            { url: "https://api.freeagent.com/v2/bank_accounts/1", name: "Monzo" },
            { url: "https://api.freeagent.com/v2/bank_accounts/2", name: "Starling" }
          ]
        },
        headers: {}
      })
      .mockResolvedValueOnce({
        data: {
          bank_transactions: [
            {
              url: "https://api.freeagent.com/v2/bank_transactions/10",
              bank_account: "https://api.freeagent.com/v2/bank_accounts/1",
              dated_on: "2026-12-01",
              amount: "-5.00",
              description: "Monzo spend",
              updated_at: "2026-12-02T01:00:00.000Z",
              bank_transaction_explanations: []
            }
          ]
        },
        headers: {}
      })
      .mockResolvedValueOnce({
        data: {
          bank_transactions: [
            {
              url: "https://api.freeagent.com/v2/bank_transactions/20",
              bank_account: "https://api.freeagent.com/v2/bank_accounts/2",
              dated_on: "2026-12-01",
              amount: "-8.00",
              description: "Starling spend",
              updated_at: "2026-12-02T02:00:00.000Z",
              bank_transaction_explanations: []
            }
          ]
        },
        headers: {}
      });

    const result = JSON.parse(
      await listBankTransactions(makeClient(get), {
        page: 1,
        per_page: 25,
        updated_since: "2026-12-01T00:00:00Z",
        response_format: ResponseFormat.JSON
      })
    ) as {
      transactions: Array<{ url: string; bank_account: string }>;
      filters: { accounts_covered: number | null; bank_account: string | null };
      watch: { suggested_next_updated_since: string | null };
    };

    expect(result.filters.bank_account).toBeNull();
    expect(result.filters.accounts_covered).toBe(2);
    expect(result.transactions).toHaveLength(2);
    expect(result.transactions[0]?.url).toContain("/20");
    expect(result.watch.suggested_next_updated_since).toBe("2026-12-02T02:00:00.000Z");
  });

  it("listBankTransactions requires a change filter when bank_account is omitted", async () => {
    await expect(
      listBankTransactions(makeClient(get), {
        page: 1,
        per_page: 25,
        response_format: ResponseFormat.JSON
      })
    ).rejects.toThrow(/bank_account is required/);
  });
});
