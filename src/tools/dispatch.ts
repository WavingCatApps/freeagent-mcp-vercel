/**
 * Shared tool dispatch: access-mode check, human confirmation, handler, audit.
 */

import type { FreeAgentApiClient } from "../services/api-client.js";
import { accessDeniedMessage, isToolAllowed } from "./access-policy.js";
import { auditToolFailure, auditToolSuccess } from "./audit-log.js";
import { ensureHumanConfirmation } from "./confirm-action.js";
import type { ToolContext, ToolDefinition } from "./register.js";

export async function dispatchTool(
  tool: ToolDefinition,
  apiClient: FreeAgentApiClient,
  params: unknown,
  ctx: ToolContext
): Promise<string> {
  if (tool.name === "freeagent_search_tools" || tool.name === "freeagent_call_tool") {
    return tool.handler(apiClient, params, ctx);
  }

  try {
    if (!isToolAllowed(tool)) {
      throw new Error(accessDeniedMessage(tool.name));
    }
    const confirmedParams = await ensureHumanConfirmation(tool, params, ctx);
    const result = await tool.handler(apiClient, confirmedParams, ctx);
    auditToolSuccess(tool, confirmedParams, result, ctx.clientId);
    return result;
  } catch (error) {
    auditToolFailure(tool, params, error, ctx.clientId);
    throw error;
  }
}
