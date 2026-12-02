/**
 * Bill Management Tools
 *
 * Supplier bills — list, get, create, update. Pairs with bank_transaction_explanations
 * for the AP side of reconciliation.
 */

import type { FreeAgentApiClient } from "../services/api-client.js";
import type { FreeAgentBill } from "../types.js";
import type {
  ListBillsInput,
  GetBillInput,
  CreateBillInput,
  UpdateBillInput,
  DeleteBillInput,
} from "../schemas/index.js";
import { formatResponse, createPaginationMetadata, extractIdFromUrl } from "../services/formatter.js";
import { applyChangeDetectionQuery, buildWatchMeta } from "../services/change-detection.js";
import { resourcePath } from "../utils/resource-path.js";
import { mapBillItemsForApi } from "../services/bill-items.js";
import { buildAttachmentPayload } from "../services/attachment-payload.js";
import { cleanupStagedAttachment } from "../services/attachment-staging.js";

export async function listBills(
  client: FreeAgentApiClient,
  params: ListBillsInput
): Promise<string> {
  const { page, per_page, view, contact, from_date, to_date, response_format } = params;

  const queryParams: Record<string, string> = {
    page: page.toString(),
    per_page: per_page.toString(),
  };
  if (view) queryParams.view = view;
  if (contact) queryParams.contact = contact;
  if (from_date) queryParams.from_date = from_date;
  if (to_date) queryParams.to_date = to_date;

  const { resolvedUpdatedSince, resolvedSort } = applyChangeDetectionQuery(
    queryParams,
    params,
    { passSortToApi: true }
  );

  const response = await client.get<{ bills: FreeAgentBill[] }>("/bills", queryParams);
  const bills = response.data.bills ?? [];
  const pagination = client.parsePaginationHeaders(response.headers, {
    page,
    perPage: per_page,
    returnedCount: bills.length
  });

  return formatResponse(
    {
      bills,
      filters: {
        updated_since: resolvedUpdatedSince ?? null,
        sort: resolvedSort ?? null,
      },
      watch: buildWatchMeta(bills, resolvedUpdatedSince),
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
      const lines: string[] = ["# FreeAgent Bills", ""];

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

      if (bills.length === 0) {
        lines.push("No bills found matching the criteria.");
        return lines.join("\n");
      }

      for (const bill of bills) {
        const id = extractIdFromUrl(bill.url);
        lines.push(`## ${bill.dated_on} — ${bill.currency ?? "GBP"} ${bill.total_value} (ID: ${id})`);
        if (bill.reference) lines.push(`Reference: ${bill.reference}`);
        lines.push(`Contact: ${bill.contact}`);
        if (bill.status) lines.push(`Status: ${bill.status}`);
        if (bill.due_on) lines.push(`Due: ${bill.due_on}`);
        lines.push("");
      }

      return lines.join("\n");
    }
  );
}

export async function getBill(
  client: FreeAgentApiClient,
  params: GetBillInput
): Promise<string> {
  const { bill_id, response_format } = params;
  const url = bill_id.startsWith("http") ? bill_id : `/bills/${bill_id}`;

  const response = await client.get<{ bill: FreeAgentBill }>(url);
  const bill = response.data.bill;

  return formatResponse(
    bill,
    response_format,
    () => {
      const lines = [`# Bill Details`, ""];
      lines.push(`- **Date**: ${bill.dated_on}`);
      lines.push(`- **Total**: ${bill.currency ?? "GBP"} ${bill.total_value}`);
      if (bill.reference) lines.push(`- **Reference**: ${bill.reference}`);
      lines.push(`- **Contact**: ${bill.contact}`);
      if (bill.status) lines.push(`- **Status**: ${bill.status}`);
      if (bill.due_on) lines.push(`- **Due**: ${bill.due_on}`);
      if (bill.paid_value) lines.push(`- **Paid**: ${bill.paid_value}`);
      if (bill.due_value) lines.push(`- **Outstanding**: ${bill.due_value}`);
      if (bill.attachment?.file_name) {
        lines.push(`- **Attachment**: ${bill.attachment.file_name}`);
      }
      if (bill.bill_items && bill.bill_items.length > 0) {
        lines.push("", "## Line items");
        for (const item of bill.bill_items) {
          const amount =
            item.total_value !== undefined
              ? `gross ${item.total_value}`
              : item.total_value_ex_tax !== undefined
                ? `net ${item.total_value_ex_tax}`
                : "amount unknown";
          const qty = item.quantity ? ` × ${item.quantity}` : "";
          const tax = item.sales_tax_rate ? `, tax ${item.sales_tax_rate}%` : "";
          const id = item.url ? ` (${extractIdFromUrl(item.url)})` : "";
          lines.push(
            `- ${item.description ?? "Line"}${id} (${item.category ?? ""}): ${amount}${qty}${tax}`
          );
        }
      }
      return lines.join("\n");
    }
  );
}

export async function createBill(
  client: FreeAgentApiClient,
  params: CreateBillInput
): Promise<string> {
  const payload: Record<string, unknown> = {
    contact: params.contact,
    dated_on: params.dated_on,
    ec_status: params.ec_status ?? "UK/Non-EC",
    bill_items: mapBillItemsForApi(params.bill_items, { requireAmount: true }),
  };
  if (params.due_on) payload.due_on = params.due_on;
  if (params.reference) payload.reference = params.reference;
  if (params.currency) payload.currency = params.currency;
  if (params.comments) payload.comments = params.comments;
  if (params.payment_terms_in_days !== undefined) {
    payload.payment_terms_in_days = params.payment_terms_in_days;
  }
  if (params.attachment) {
    payload.attachment = await buildAttachmentPayload(params.attachment);
  }

  const response = await client.post<{ bill: FreeAgentBill }>("/bills", { bill: payload });
  await cleanupStagedAttachment(params.attachment?.upload_id);
  const bill = response.data.bill;
  const billId = extractIdFromUrl(bill.url);
  const attachmentInfo = params.attachment
    ? ` with attachment (${params.attachment.file_name ?? params.attachment.path ?? params.attachment.upload_id ?? "file"})`
    : "";

  return (
    `✅ Created bill ${billId}${attachmentInfo}\n\n` +
    `**Date**: ${bill.dated_on}\n` +
    `**Total**: ${bill.currency ?? "GBP"} ${bill.total_value}\n` +
    (bill.reference ? `**Reference**: ${bill.reference}\n` : "") +
    `**Contact**: ${bill.contact}\n` +
    `**URL**: ${bill.url}`
  );
}


export async function updateBill(
  client: FreeAgentApiClient,
  params: UpdateBillInput
): Promise<string> {
  const { bill_id, attachment, bill_items, ...fields } = params;
  const path = resourcePath(bill_id, "bills");
  const body: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    if (v !== undefined) body[k] = v;
  }
  if (bill_items !== undefined) {
    body.bill_items = mapBillItemsForApi(bill_items);
  }
  if (attachment !== undefined) {
    body.attachment = await buildAttachmentPayload(attachment);
  }

  const response = await client.put<{ bill: FreeAgentBill }>(path, { bill: body });
  await cleanupStagedAttachment(attachment?.upload_id);
  const bill = response.data.bill;
  const attachmentInfo = attachment
    ? ` with attachment (${attachment.file_name ?? attachment.path ?? attachment.upload_id ?? "file"})`
    : "";
  return (
    `✅ Bill updated ${extractIdFromUrl(bill.url)}${attachmentInfo}\n\n` +
    `**Total**: ${bill.currency ?? "GBP"} ${bill.total_value}\n` +
    `**URL**: ${bill.url}`
  );
}

export async function deleteBill(
  client: FreeAgentApiClient,
  params: DeleteBillInput
): Promise<string> {
  await client.delete(resourcePath(params.bill_id, "bills"));
  return `✅ Bill deleted: ${params.bill_id}`;
}
