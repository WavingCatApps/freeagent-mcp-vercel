/**
 * Estimate Management Tools
 *
 * Estimates are proposals sent to a contact that can be approved by them and
 * converted into invoices. Mirrors the invoice shape closely.
 */

import type { FreeAgentApiClient } from "../services/api-client.js";
import type { FreeAgentEstimate } from "../types.js";
import type {
  ListEstimatesInput,
  GetEstimateInput,
  CreateEstimateInput,
  TransitionEstimateInput,
  UpdateEstimateInput,
  DeleteEstimateInput,
  DuplicateEstimateInput,
  SendEstimateEmailInput,
} from "../schemas/index.js";
import { formatResponse, createPaginationMetadata, computeDiscountAmount, formatCurrency, extractIdFromUrl } from "../services/formatter.js";
import { applyChangeDetectionQuery, buildWatchMeta } from "../services/change-detection.js";
import {
  buildSendEmailHash,
  cleanupStagedEmailAttachments,
} from "../services/send-email-payload.js";
import { resourcePath, resourceId } from "../utils/resource-path.js";

export async function listEstimates(
  client: FreeAgentApiClient,
  params: ListEstimatesInput
): Promise<string> {
  const { page, per_page, view, contact, project, response_format } = params;

  const queryParams: Record<string, string> = {
    page: page.toString(),
    per_page: per_page.toString(),
  };
  if (view) queryParams.view = view;
  if (contact) queryParams.contact = contact;
  if (project) queryParams.project = project;

  const { resolvedUpdatedSince, resolvedSort } = applyChangeDetectionQuery(
    queryParams,
    params,
    { passSortToApi: true }
  );

  const response = await client.get<{ estimates: FreeAgentEstimate[] }>("/estimates", queryParams);
  const estimates = response.data.estimates ?? [];
  const pagination = client.parsePaginationHeaders(response.headers, {
    page,
    perPage: per_page,
    returnedCount: estimates.length
  });

  return formatResponse(
    {
      estimates,
      filters: {
        updated_since: resolvedUpdatedSince ?? null,
        sort: resolvedSort ?? null,
      },
      watch: buildWatchMeta(estimates, resolvedUpdatedSince),
      pagination: {
        page,
        per_page,
        total_count: pagination.totalCount,
        has_more: pagination.hasMore,
        next_page: pagination.nextPage,
      },
    },
    response_format,
    () => {
      const lines: string[] = ["# FreeAgent Estimates", ""];

      if (resolvedUpdatedSince) {
        lines.push(`Updated since: ${resolvedUpdatedSince}`, "");
      }

      if (pagination.totalCount !== undefined) {
        lines.push(
          createPaginationMetadata({
            page,
            perPage: per_page,
            totalCount: pagination.totalCount,
            hasMore: pagination.hasMore,
            nextPage: pagination.nextPage,
          })
        );
        lines.push("");
      }

      if (estimates.length === 0) {
        lines.push("No estimates found matching the criteria.");
        return lines.join("\n");
      }

      for (const est of estimates) {
        const id = extractIdFromUrl(est.url);
        lines.push(`## ${est.dated_on} — ${est.currency ?? "GBP"} ${est.total_value ?? "0.00"} (ID: ${id})`);
        if (est.reference) lines.push(`Reference: ${est.reference}`);
        if (est.status) lines.push(`Status: ${est.status}`);
        lines.push(`Contact: ${est.contact}`);
        if (est.expires_on) lines.push(`Expires: ${est.expires_on}`);
        lines.push("");
      }

      return lines.join("\n");
    }
  );
}

export async function getEstimate(
  client: FreeAgentApiClient,
  params: GetEstimateInput
): Promise<string> {
  const { estimate_id, response_format } = params;
  const url = estimate_id.startsWith("http") ? estimate_id : `/estimates/${estimate_id}`;

  const response = await client.get<{ estimate: FreeAgentEstimate }>(url);
  const est = response.data.estimate;

  return formatResponse(
    est,
    response_format,
    () => {
      const lines = [`# Estimate Details`, ""];
      lines.push(`- **Date**: ${est.dated_on}`);
      if (est.expires_on) lines.push(`- **Expires**: ${est.expires_on}`);
      if (est.reference) lines.push(`- **Reference**: ${est.reference}`);
      if (est.status) lines.push(`- **Status**: ${est.status}`);
      lines.push(`- **Contact**: ${est.contact}`);
      if (est.total_value) {
        lines.push(`- **Total**: ${est.currency ?? "GBP"} ${est.total_value}`);
      }
      if (est.discount_percent && parseFloat(est.discount_percent) > 0) {
        const discountAmount = computeDiscountAmount(est.net_value, est.discount_percent);
        const amountStr = discountAmount !== null
          ? ` (${formatCurrency(discountAmount.toFixed(2), est.currency)} off)`
          : "";
        lines.push(`- **Discount**: ${est.discount_percent}%${amountStr}`);
      }
      if (est.estimate_items && est.estimate_items.length > 0) {
        lines.push("", "## Line items");
        for (const item of est.estimate_items) {
          lines.push(`- ${item.description} (${item.item_type}): ${item.quantity} × ${item.price}`);
        }
      }
      if (est.comments) lines.push("", `## Comments`, est.comments);
      return lines.join("\n");
    }
  );
}

export async function createEstimate(
  client: FreeAgentApiClient,
  params: CreateEstimateInput
): Promise<string> {
  const contactUrl = params.contact.startsWith("http")
    ? params.contact
    : `https://api.freeagent.com/v2/contacts/${params.contact}`;

  const payload: Record<string, unknown> = {
    contact: contactUrl,
    dated_on: params.dated_on,
    currency: params.currency,
    ec_status: params.ec_status ?? "UK/Non-EC",
    estimate_items: params.estimate_items,
  };
  if (params.expires_on) payload.expires_on = params.expires_on;
  if (params.reference) payload.reference = params.reference;
  if (params.comments) payload.comments = params.comments;
  if (params.terms_and_conditions) payload.terms_and_conditions = params.terms_and_conditions;
  if (params.payment_terms_in_days !== undefined) {
    payload.payment_terms_in_days = params.payment_terms_in_days;
  }
  if (params.discount_percent) payload.discount_percent = params.discount_percent;

  const response = await client.post<{ estimate: FreeAgentEstimate }>("/estimates", {
    estimate: payload,
  });
  const est = response.data.estimate;
  const id = extractIdFromUrl(est.url);

  return (
    `✅ Drafted estimate ${id}\n\n` +
    `**Date**: ${est.dated_on}\n` +
    (est.reference ? `**Reference**: ${est.reference}\n` : "") +
    (est.total_value ? `**Total**: ${est.currency ?? "GBP"} ${est.total_value}\n` : "") +
    `**Contact**: ${est.contact}\n` +
    `**URL**: ${est.url}`
  );
}

export async function transitionEstimate(
  client: FreeAgentApiClient,
  params: TransitionEstimateInput
): Promise<string> {
  const id = params.estimate_id.startsWith("http")
    ? extractIdFromUrl(params.estimate_id)
    : params.estimate_id;

  const path = `/estimates/${id}/transitions/${params.action}`;
  const response = await client.put<{ estimate: FreeAgentEstimate }>(path);
  const est = response.data.estimate;

  return (
    `✅ ${params.action} applied to estimate ${extractIdFromUrl(est.url)}\n\n` +
    (est.status ? `**Status**: ${est.status}\n` : "") +
    `**Date**: ${est.dated_on}\n` +
    (est.total_value ? `**Total**: ${est.currency ?? "GBP"} ${est.total_value}\n` : "") +
    `**URL**: ${est.url}`
  );
}


export async function updateEstimate(
  client: FreeAgentApiClient,
  params: UpdateEstimateInput
): Promise<string> {
  const { estimate_id, ...fields } = params;
  const body: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) if (v !== undefined) body[k] = v;
  const response = await client.put<{ estimate: FreeAgentEstimate }>(
    resourcePath(estimate_id, "estimates"),
    { estimate: body }
  );
  return `✅ Estimate updated ${extractIdFromUrl(response.data.estimate.url)}\n**URL**: ${response.data.estimate.url}`;
}

export async function deleteEstimate(
  client: FreeAgentApiClient,
  params: DeleteEstimateInput
): Promise<string> {
  await client.delete(resourcePath(params.estimate_id, "estimates"));
  return `✅ Estimate deleted: ${params.estimate_id}`;
}

export async function duplicateEstimate(
  client: FreeAgentApiClient,
  params: DuplicateEstimateInput
): Promise<string> {
  const id = resourceId(params.estimate_id);
  const response = await client.post<{ estimate: FreeAgentEstimate }>(`/estimates/${id}/duplicate`);
  return `✅ Estimate duplicated → ${extractIdFromUrl(response.data.estimate.url)}\n**URL**: ${response.data.estimate.url}`;
}

export async function sendEstimateEmail(
  client: FreeAgentApiClient,
  params: SendEstimateEmailInput
): Promise<string> {
  const id = resourceId(params.estimate_id);
  const { email, stagedUploadIds } = await buildSendEmailHash({
    to: params.to,
    cc: params.cc,
    subject: params.subject,
    body: params.body,
    from: params.from,
    attachments: params.attachments,
  });
  await client.post(`/estimates/${id}/send_email`, { estimate: { email } });
  await cleanupStagedEmailAttachments(stagedUploadIds);
  return `✅ Estimate email sent for ${params.estimate_id}`;
}
