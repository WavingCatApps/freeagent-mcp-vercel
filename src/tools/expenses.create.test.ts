import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { FreeAgentApiClient } from "../services/api-client.js";
import { amountToGrossValue, createExpense } from "./expenses.js";
import { CreateExpenseInputSchema } from "../schemas/index.js";

interface Call {
  method: "get" | "post";
  path: string;
  params?: unknown;
  body?: unknown;
}

function makeClient(handlers: {
  get?: (path: string, params?: unknown) => unknown;
  post?: (path: string, body?: unknown) => unknown;
}): { client: FreeAgentApiClient; calls: Call[] } {
  const calls: Call[] = [];
  const client = {
    get: vi.fn(async (path: string, params?: unknown) => {
      calls.push({ method: "get", path, params });
      const data = handlers.get?.(path, params);
      return { data, headers: {} };
    }),
    post: vi.fn(async (path: string, body?: unknown) => {
      calls.push({ method: "post", path, body });
      const data = handlers.post?.(path, body);
      return { data, headers: {} };
    }),
  } as unknown as FreeAgentApiClient;
  return { client, calls };
}

const soleUser = {
  url: "https://api.freeagent.com/v2/users/1",
  email: "owner@example.com",
  first_name: "Owner",
  last_name: "User",
  role: "Owner",
  permission_level: 8,
};

const travelCategory = {
  url: "https://api.freeagent.com/v2/categories/285",
  description: "Travel",
  nominal_code: "285",
};

describe("amountToGrossValue", () => {
  it("negates for expense and keeps positive for refund", () => {
    expect(amountToGrossValue("12.5", "expense")).toBe("-12.50");
    expect(amountToGrossValue("8", "refund")).toBe("8.00");
  });

  it("rejects non-positive amounts", () => {
    expect(() => amountToGrossValue("-1")).toThrow(/positive decimal/);
    expect(() => amountToGrossValue("0")).toThrow(/positive decimal/);
  });
});

describe("CreateExpenseInputSchema", () => {
  it("accepts amount without gross_value", () => {
    const parsed = CreateExpenseInputSchema.parse({
      category: "Travel",
      amount: "12.50",
    });
    expect(parsed.amount).toBe("12.50");
  });

  it("rejects amount and gross_value together", () => {
    expect(() =>
      CreateExpenseInputSchema.parse({
        category: "285",
        amount: "12.50",
        gross_value: "-12.50",
      })
    ).toThrow(/not both/);
  });

  it("rejects kind without amount", () => {
    expect(() =>
      CreateExpenseInputSchema.parse({
        category: "285",
        gross_value: "-12.50",
        kind: "expense",
      })
    ).toThrow(/only valid with `amount`/);
  });
});

describe("createExpense ergonomics", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-23T12:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("applies amount+kind, resolves category/user, defaults dated_on", async () => {
    const { client, calls } = makeClient({
      get: (path) => {
        if (path === "/categories/285") return { category: travelCategory };
        if (path === "/users") return { users: [soleUser] };
      },
      post: () => ({
        expense: {
          url: "https://api.freeagent.com/v2/expenses/500",
          user: soleUser.url,
          category: travelCategory.url,
          dated_on: "2026-04-23",
          gross_value: "-12.50",
        },
      }),
    });

    const result = await createExpense(client, {
      category: "285",
      amount: "12.50",
      kind: "expense",
    });

    expect(result).toContain("Successfully created expense");
    expect(result).toContain("Expense ID**: 500");

    const post = calls.find((c) => c.method === "post");
    expect(post?.body).toMatchObject({
      expense: {
        user: soleUser.url,
        category: travelCategory.url,
        dated_on: "2026-04-23",
        gross_value: "-12.50",
        ec_status: "UK/Non-EC",
      },
    });
  });

  it("still accepts raw negative gross_value", async () => {
    const { client, calls } = makeClient({
      get: (path) => {
        if (path === "/categories/285") return { category: travelCategory };
        if (path === "/users") return { users: [soleUser] };
      },
      post: () => ({
        expense: {
          url: "https://api.freeagent.com/v2/expenses/501",
          user: soleUser.url,
          category: travelCategory.url,
          dated_on: "2026-01-01",
          gross_value: "-9.99",
        },
      }),
    });

    await createExpense(client, {
      category: "285",
      user: soleUser.url,
      dated_on: "2026-01-01",
      gross_value: "-9.99",
    });

    const post = calls.find((c) => c.method === "post");
    expect(post?.body).toMatchObject({
      expense: { gross_value: "-9.99", dated_on: "2026-01-01" },
    });
  });
});
