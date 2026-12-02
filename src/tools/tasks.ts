import { FreeAgentApiClient } from "../services/api-client.js";
import { ResponseFormat } from "../constants.js";
import type { FreeAgentTask } from "../types.js";
import type { ListTasksInput, GetTaskInput, CreateTaskInput, UpdateTaskInput, DeleteTaskInput } from "../schemas/index.js";
import {
  applyChangeDetectionQuery,
  buildWatchMeta,
  sortByListOption
} from "../services/change-detection.js";
import { formatResponse } from "../services/formatter.js";
import { resourcePath } from "../utils/resource-path.js";

/**
 * List all tasks in FreeAgent
 */
export async function listTasks(
  apiClient: FreeAgentApiClient,
  params: ListTasksInput
): Promise<string> {
  const queryParams: Record<string, string | number> = {
    page: params.page,
    per_page: params.per_page
  };

  if (params.view) queryParams.view = params.view;
  if (params.project) queryParams.project = params.project;

  const { resolvedUpdatedSince, resolvedSort } = applyChangeDetectionQuery(
    queryParams,
    params,
    { passSortToApi: true }
  );

  const response = await apiClient.get<{ tasks: FreeAgentTask[] }>("/tasks", queryParams);
  let tasks = response.data.tasks || [];
  tasks = sortByListOption(tasks, resolvedSort);

  return formatResponse(
    {
      tasks,
      filters: {
        updated_since: resolvedUpdatedSince ?? null,
        sort: resolvedSort ?? null
      },
      watch: buildWatchMeta(tasks, resolvedUpdatedSince)
    },
    params.response_format,
    () => {
      if (tasks.length === 0) return "No tasks found.";
      const lines: string[] = [`Found ${tasks.length} task(s):`, ""];
      if (resolvedUpdatedSince) {
        lines.push(`Updated since: ${resolvedUpdatedSince}`, "");
      }
      for (const task of tasks) {
        lines.push(
          [
            `Task: ${task.name}`,
            `  URL: ${task.url}`,
            `  Project: ${task.project}`,
            `  Status: ${task.status}`,
            `  Billable: ${task.is_billable ? "Yes" : "No"}`,
            task.billing_rate
              ? `  Billing Rate: ${task.billing_rate} per ${task.billing_period}`
              : null,
            `  Currency: ${task.currency}`,
            task.updated_at ? `  Updated: ${task.updated_at}` : null
          ]
            .filter(Boolean)
            .join("\n")
        );
        lines.push("");
      }
      return lines.join("\n").trimEnd();
    }
  );
}

/**
 * Get details of a specific task
 */
export async function getTask(
  apiClient: FreeAgentApiClient,
  params: GetTaskInput
): Promise<string> {
  const taskId = params.task_id.replace(/^.*\/tasks\//, "");
  const response = await apiClient.get<{ task: FreeAgentTask }>(`/tasks/${taskId}`);
  const task = response.data.task;

  if (params.response_format === ResponseFormat.JSON) {
    return JSON.stringify(task, null, 2);
  }

  const details = [
    `Task Details:`,
    `  Name: ${task.name}`,
    `  URL: ${task.url}`,
    `  Project: ${task.project}`,
    `  Status: ${task.status}`,
    `  Billable: ${task.is_billable ? "Yes" : "No"}`,
    task.billing_rate ? `  Billing Rate: ${task.billing_rate}` : null,
    task.billing_period ? `  Billing Period: ${task.billing_period}` : null,
    `  Currency: ${task.currency}`,
    `  Is deletable: ${task.is_deletable}`,
    `  Created: ${task.created_at}`,
    `  Updated: ${task.updated_at}`,
  ]
    .filter(Boolean)
    .join("\n");

  return details;
}

/**
 * Create a new task in FreeAgent
 */
export async function createTask(
  apiClient: FreeAgentApiClient,
  params: CreateTaskInput
): Promise<string> {
  const taskData: Record<string, unknown> = {
    name: params.name,
    project: params.project,
    is_billable: params.is_billable ?? true,
    status: params.status || "Active",
  };

  if (params.billing_rate) taskData.billing_rate = params.billing_rate;
  if (params.billing_period) taskData.billing_period = params.billing_period;

  const response = await apiClient.post<{ task: FreeAgentTask }>("/tasks", { task: taskData });
  const task = response.data.task;

  return [
    `Task created successfully!`,
    `  Name: ${task.name}`,
    `  URL: ${task.url}`,
    `  Project: ${task.project}`,
    `  Status: ${task.status}`,
    `  Billable: ${task.is_billable ? "Yes" : "No"}`,
    task.billing_rate ? `  Billing Rate: ${task.billing_rate} per ${task.billing_period}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

export async function updateTask(
  apiClient: FreeAgentApiClient,
  params: UpdateTaskInput
): Promise<string> {
  const { task_id, ...fields } = params;
  const path = resourcePath(task_id, "tasks");
  const body: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    if (v !== undefined) body[k] = v;
  }
  const response = await apiClient.put<{ task: FreeAgentTask }>(path, { task: body });
  const task = response.data.task;
  return `✅ Task updated: ${task.name} (${task.url})`;
}

export async function deleteTask(
  apiClient: FreeAgentApiClient,
  params: DeleteTaskInput
): Promise<string> {
  await apiClient.delete(resourcePath(params.task_id, "tasks"));
  return `✅ Task deleted: ${params.task_id}`;
}
