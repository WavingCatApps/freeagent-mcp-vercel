/**
 * Write-only structured audit log for FreeAgent MCP tool calls.
 *
 * Emitted as one JSON line on stderr so stdio MCP traffic on stdout stays
 * intact. Useful on long-lived hosts (stdio, Docker, other HTTP). Vercel
 * Hobby retains runtime logs for about an hour, so this is a host-side
 * record rather than a Hobby dashboard archive.
 *
 * Never logs tokens, attachment bytes, or email bodies.
 */

import { resolveAccessMode } from "./access-policy.js";
import type { ToolDefinition } from "./register.js";

export type AuditOutcome = "ok" | "denied" | "error";

export interface AuditEvent {
  timestamp: string;
  component: "freeagent-audit";
  tool: string;
  access_mode: string;
  client_id?: string;
  resource_ids: Record<string, string>;
  outcome: AuditOutcome;
  summary: string;
}

const SKIP_KEYS = new Set([
  "confirm",
  "attachment",
  "attachments",
  "data",
  "response_format",
  "page",
  "per_page",
]);

const MAX_VALUE_LENGTH = 120;
const MAX_SUMMARY_LENGTH = 240;

type AuditWriter = (line: string) => void;

let auditWriter: AuditWriter = (line) => {
  console.error(line);
};

/** Test helper: replace the stderr writer. Pass undefined to restore. */
export function setAuditLogWriter(writer?: AuditWriter): void {
  auditWriter = writer ?? ((line) => {
    console.error(line);
  });
}

export function shouldAuditTool(tool: ToolDefinition): boolean {
  if (tool.name === "freeagent_search_tools" || tool.name === "freeagent_call_tool") {
    return false;
  }
  return !tool.annotations.readOnlyHint;
}

export function extractResourceIds(params: unknown): Record<string, string> {
  if (params == null || typeof params !== "object" || Array.isArray(params)) {
    return {};
  }
  const ids: Record<string, string> = {};
  for (const [key, value] of Object.entries(params as Record<string, unknown>)) {
    if (SKIP_KEYS.has(key)) continue;
    if (!(key.endsWith("_id") || key === "contact" || key === "nominal_code" || key === "period_ends_on" || key === "action" || key === "to")) {
      continue;
    }
    if (value === undefined || value === null || value === "") continue;
    if (typeof value === "object") continue;
    const text = String(value);
    ids[key] = text.length > MAX_VALUE_LENGTH ? `${text.slice(0, MAX_VALUE_LENGTH)}…` : text;
  }
  return ids;
}

export function summariseAuditResult(
  tool: ToolDefinition,
  params: unknown,
  result?: string
): string {
  if (result) {
    const firstLine = result.trim().split("\n")[0]?.trim() ?? "";
    if (firstLine && !firstLine.startsWith("{") && !firstLine.startsWith("[")) {
      return firstLine.length > MAX_SUMMARY_LENGTH
        ? `${firstLine.slice(0, MAX_SUMMARY_LENGTH)}…`
        : firstLine;
    }
  }
  const ids = extractResourceIds(params);
  const detail = Object.entries(ids)
    .map(([key, value]) => `${key}=${value}`)
    .join(", ");
  const summary = detail ? `${tool.title} (${detail})` : tool.title;
  return summary.length > MAX_SUMMARY_LENGTH
    ? `${summary.slice(0, MAX_SUMMARY_LENGTH)}…`
    : summary;
}

export function classifyAuditError(error: unknown): Exclude<AuditOutcome, "ok"> {
  const message = error instanceof Error ? error.message : String(error);
  if (
    /not available in FREEAGENT_ACCESS_MODE/i.test(message) ||
    /needs human confirmation/i.test(message) ||
    /Confirmation (cancelled|declined)/i.test(message)
  ) {
    return "denied";
  }
  return "error";
}

export function emitAuditEvent(event: Omit<AuditEvent, "timestamp" | "component" | "access_mode"> & {
  access_mode?: string;
}): void {
  const payload: AuditEvent = {
    timestamp: new Date().toISOString(),
    component: "freeagent-audit",
    access_mode: event.access_mode ?? resolveAccessMode(),
    tool: event.tool,
    resource_ids: event.resource_ids,
    outcome: event.outcome,
    summary: event.summary,
    ...(event.client_id ? { client_id: event.client_id } : {}),
  };
  auditWriter(JSON.stringify(payload));
}

export function auditToolSuccess(
  tool: ToolDefinition,
  params: unknown,
  result: string,
  clientId?: string
): void {
  if (!shouldAuditTool(tool)) return;
  emitAuditEvent({
    tool: tool.name,
    client_id: clientId,
    resource_ids: extractResourceIds(params),
    outcome: "ok",
    summary: summariseAuditResult(tool, params, result),
  });
}

export function auditToolFailure(
  tool: ToolDefinition,
  params: unknown,
  error: unknown,
  clientId?: string
): void {
  if (!shouldAuditTool(tool)) return;
  const outcome = classifyAuditError(error);
  const message = error instanceof Error ? error.message : String(error);
  emitAuditEvent({
    tool: tool.name,
    client_id: clientId,
    resource_ids: extractResourceIds(params),
    outcome,
    summary: summariseAuditResult(tool, params, message),
  });
}
