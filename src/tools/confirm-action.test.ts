import { describe, expect, it, vi } from "vitest";
import type { ToolContext, ToolDefinition } from "./register.js";
import { ensureHumanConfirmation, summariseHighImpactAction } from "./confirm-action.js";

function highImpactTool(): ToolDefinition {
  return {
    name: "freeagent_delete_invoice",
    title: "FreeAgent Delete Invoice",
    description: "Delete an invoice.",
    inputSchema: {},
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: true,
    },
    handler: async () => "deleted",
  };
}

function ordinaryTool(): ToolDefinition {
  return {
    name: "freeagent_create_expense",
    title: "Create FreeAgent Expense",
    description: "Create an expense.",
    inputSchema: {},
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    },
    handler: async () => "created",
  };
}

describe("ensureHumanConfirmation", () => {
  it("does not elicit for ordinary bookkeeping tools", async () => {
    const elicit = vi.fn();
    const ctx: ToolContext = { clientSupportsElicitation: true, elicit };
    const params = await ensureHumanConfirmation(ordinaryTool(), { amount: 12 }, ctx);
    expect(elicit).not.toHaveBeenCalled();
    expect(params).toEqual({ amount: 12 });
  });

  it("asks the person when elicitation is available and ignores confirm=true", async () => {
    const elicit = vi.fn(async () => ({
      action: "accept" as const,
      content: { decision: "approve" },
    }));
    const ctx: ToolContext = { clientSupportsElicitation: true, elicit };
    const params = await ensureHumanConfirmation(
      highImpactTool(),
      { invoice_id: "42", confirm: true },
      ctx
    );
    expect(elicit).toHaveBeenCalledOnce();
    expect(params).toEqual({ invoice_id: "42" });
    const elicitArg = (elicit.mock.calls as unknown as Array<[{ message: string }]>)[0][0];
    expect(elicitArg.message).toMatch(/invoice_id=42/);
  });

  it("refuses the action when the person declines elicitation", async () => {
    const elicit = vi.fn(async () => ({
      action: "accept" as const,
      content: { decision: "reject" },
    }));
    const ctx: ToolContext = { clientSupportsElicitation: true, elicit };
    await expect(
      ensureHumanConfirmation(highImpactTool(), { invoice_id: "42" }, ctx)
    ).rejects.toThrow(/declined/);
  });

  it("refuses high-impact actions when elicitation is unavailable, even with confirm=true", async () => {
    const ctx: ToolContext = {
      clientSupportsElicitation: false,
      elicit: vi.fn(),
    };
    await expect(
      ensureHumanConfirmation(highImpactTool(), { invoice_id: "42" }, ctx)
    ).rejects.toThrow(/cannot show an MCP confirmation prompt/);

    await expect(
      ensureHumanConfirmation(
        highImpactTool(),
        { invoice_id: "42", confirm: true },
        ctx
      )
    ).rejects.toThrow(/confirm flag sent by the agent is not accepted/);
    expect(ctx.elicit).not.toHaveBeenCalled();
  });

  it("refuses if elicitation cannot run on this transport, even with confirm=true", async () => {
    const elicit = vi.fn(async () => {
      throw new Error("Client does not support form elicitation.");
    });
    const ctx: ToolContext = { clientSupportsElicitation: true, elicit };
    await expect(
      ensureHumanConfirmation(
        highImpactTool(),
        { invoice_id: "9", confirm: true },
        ctx
      )
    ).rejects.toThrow(/cannot show an MCP confirmation prompt/);
  });
});

describe("summariseHighImpactAction", () => {
  it("includes identifying arguments and skips unrelated fields", () => {
    const summary = summariseHighImpactAction(highImpactTool(), {
      invoice_id: "77",
      response_format: "json",
    });
    expect(summary).toContain("Delete Invoice");
    expect(summary).toContain("invoice_id=77");
    expect(summary).not.toContain("response_format");
  });
});
