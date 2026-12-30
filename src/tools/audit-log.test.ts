import { afterEach, describe, expect, it } from "vitest";
import {
  auditToolFailure,
  auditToolSuccess,
  classifyAuditError,
  extractResourceIds,
  setAuditLogWriter,
  shouldAuditTool,
  summariseAuditResult,
} from "./audit-log.js";
import type { ToolDefinition } from "./register.js";
import { dispatchTool } from "./dispatch.js";
import type { FreeAgentApiClient } from "../services/api-client.js";

function tool(overrides: Partial<ToolDefinition> = {}): ToolDefinition {
  return {
    name: overrides.name ?? "freeagent_create_invoice",
    title: overrides.title ?? "Create FreeAgent Invoice",
    description: "Create an invoice.",
    inputSchema: {},
    annotations: overrides.annotations ?? {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    },
    handler: overrides.handler ?? (async () => "✅ Invoice created successfully: 12"),
  };
}

const lines: string[] = [];

afterEach(() => {
  lines.length = 0;
  setAuditLogWriter();
  delete process.env.FREEAGENT_ACCESS_MODE;
});

describe("audit log helpers", () => {
  it("skips read-only tools and meta-tools", () => {
    expect(shouldAuditTool(tool({
      name: "freeagent_list_invoices",
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }))).toBe(false);
    expect(shouldAuditTool(tool({ name: "freeagent_call_tool" }))).toBe(false);
    expect(shouldAuditTool(tool())).toBe(true);
  });

  it("extracts resource ids and skips secrets and attachments", () => {
    expect(extractResourceIds({
      invoice_id: "42",
      contact: "Acme",
      confirm: true,
      attachment: { data: "abc" },
      response_format: "json",
    })).toEqual({ invoice_id: "42", contact: "Acme" });
  });

  it("prefers the first markdown line of a successful result", () => {
    expect(summariseAuditResult(tool(), { invoice_id: "1" }, "✅ Invoice created successfully: 12\n\nStatus: Draft"))
      .toBe("✅ Invoice created successfully: 12");
  });

  it("classifies access and confirmation failures as denied", () => {
    expect(classifyAuditError(new Error("Tool x is not available in FREEAGENT_ACCESS_MODE=books."))).toBe("denied");
    expect(classifyAuditError(new Error("freeagent_delete_invoice needs human confirmation before it runs"))).toBe("denied");
    expect(classifyAuditError(new Error("FreeAgent 500"))).toBe("error");
  });
});

describe("audit emission", () => {
  it("writes a JSON line for successful writes", () => {
    setAuditLogWriter((line) => lines.push(line));
    auditToolSuccess(tool(), { contact: "7" }, "✅ Invoice created successfully: 12", "cursor-client");
    expect(lines).toHaveLength(1);
    const event = JSON.parse(lines[0]!);
    expect(event).toMatchObject({
      component: "freeagent-audit",
      tool: "freeagent_create_invoice",
      client_id: "cursor-client",
      outcome: "ok",
      resource_ids: { contact: "7" },
    });
    expect(event.summary).toMatch(/Invoice created/);
    expect(JSON.stringify(event)).not.toMatch(/token/i);
  });

  it("does not write for read-only tools", () => {
    setAuditLogWriter((line) => lines.push(line));
    auditToolSuccess(
      tool({
        name: "freeagent_list_invoices",
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      }),
      {},
      "[]"
    );
    auditToolFailure(tool({ name: "freeagent_get_company", annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true } }), {}, new Error("nope"));
    expect(lines).toHaveLength(0);
  });
});

describe("dispatchTool audit", () => {
  it("logs denied writes and still throws", async () => {
    setAuditLogWriter((line) => lines.push(line));
    process.env.FREEAGENT_ACCESS_MODE = "read";
    const write = tool();
    await expect(
      dispatchTool(write, {} as FreeAgentApiClient, { contact: "1" }, {
        clientSupportsElicitation: false,
        elicit: async () => ({ action: "cancel" }) as never,
        clientId: "stdio",
      })
    ).rejects.toThrow(/FREEAGENT_ACCESS_MODE=read/);
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0]!)).toMatchObject({
      tool: "freeagent_create_invoice",
      outcome: "denied",
      client_id: "stdio",
    });
  });
});
