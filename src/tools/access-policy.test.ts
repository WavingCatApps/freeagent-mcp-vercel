import { afterEach, describe, expect, it } from "vitest";
import { toolDefinitions } from "./register.js";
import {
  FULL_ONLY_TOOL_NAMES,
  isToolAllowed,
  resolveAccessMode,
  visibleToolDefinitions,
  withConfirmationSchema,
} from "./access-policy.js";

const originalMode = process.env.FREEAGENT_ACCESS_MODE;

afterEach(() => {
  if (originalMode === undefined) delete process.env.FREEAGENT_ACCESS_MODE;
  else process.env.FREEAGENT_ACCESS_MODE = originalMode;
});

describe("resolveAccessMode", () => {
  it("defaults to full when unset", () => {
    expect(resolveAccessMode(undefined)).toBe("full");
    expect(resolveAccessMode("")).toBe("full");
  });

  it("accepts read, books, and full case-insensitively", () => {
    expect(resolveAccessMode("READ")).toBe("read");
    expect(resolveAccessMode(" books ")).toBe("books");
    expect(resolveAccessMode("full")).toBe("full");
  });

  it("fails closed to read for unknown values", () => {
    expect(resolveAccessMode("write")).toBe("read");
    expect(resolveAccessMode("admin")).toBe("read");
  });
});

describe("access catalog filtering", () => {
  it("keeps every catalog tool in full mode", () => {
    expect(visibleToolDefinitions(toolDefinitions, "full")).toHaveLength(toolDefinitions.length);
  });

  it("exposes only read-only tools in read mode", () => {
    const visible = visibleToolDefinitions(toolDefinitions, "read");
    expect(visible.length).toBeGreaterThan(20);
    expect(visible.every((tool) => tool.annotations.readOnlyHint)).toBe(true);
    expect(visible.map((tool) => tool.name)).toContain("freeagent_list_invoices");
    expect(visible.map((tool) => tool.name)).not.toContain("freeagent_create_expense");
    expect(visible.map((tool) => tool.name)).not.toContain("freeagent_delete_invoice");
  });

  it("hides full-only tools in books mode but keeps day-to-day writes", () => {
    const names = visibleToolDefinitions(toolDefinitions, "books").map((tool) => tool.name);
    expect(names).toContain("freeagent_create_invoice");
    expect(names).toContain("freeagent_reconcile_bank_transaction");
    expect(names).toContain("freeagent_transition_invoice");
    expect(names).not.toContain("freeagent_delete_invoice");
    expect(names).not.toContain("freeagent_send_invoice_email");
    expect(names).not.toContain("freeagent_transition_vat_return");
  });

  it("marks every destructive catalog tool as full-only", () => {
    const missing = toolDefinitions
      .filter((tool) => tool.annotations.destructiveHint)
      .map((tool) => tool.name)
      .filter((name) => !FULL_ONLY_TOOL_NAMES.has(name));
    expect(missing).toEqual([]);
  });

  it("marks high-impact tools as requiring elicitation approval", () => {
    const del = toolDefinitions.find((tool) => tool.name === "freeagent_delete_invoice")!;
    const guarded = withConfirmationSchema(del);
    expect(guarded.inputSchema).not.toHaveProperty("confirm");
    expect(guarded.description).toMatch(/Requires approval from the person through MCP elicitation/);
    const list = toolDefinitions.find((tool) => tool.name === "freeagent_list_invoices")!;
    expect(withConfirmationSchema(list).description).toBe(list.description);
  });

  it("treats create_expense as allowed in books and denied in read", () => {
    const create = toolDefinitions.find((tool) => tool.name === "freeagent_create_expense")!;
    expect(isToolAllowed(create, "books")).toBe(true);
    expect(isToolAllowed(create, "read")).toBe(false);
    expect(isToolAllowed(create, "full")).toBe(true);
  });
});
