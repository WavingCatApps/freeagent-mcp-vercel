/**
 * Invoice Management Tools for FreeAgent
 */

import type { FreeAgentApiClient } from "../services/api-client.js";
import { ResponseFormat } from "../constants.js";
import type { FreeAgentContact, FreeAgentInvoice } from "../types.js";
import type { ToolContext } from "./register.js";
import { formatDate, formatCurrency, formatResponse, truncateIfNeeded, createPaginationMetadata, computeDiscountAmount, extractIdFromUrl } from "../services/formatter.js";
import { applyChangeDetectionQuery, buildWatchMeta } from "../services/change-detection.js";
import {
  buildSendEmailHash,
  cleanupStagedEmailAttachments,
} from "../services/send-email-payload.js";
import { resourcePath, resourceId } from "../utils/resource-path.js";
import type {
  ListInvoicesInput,
  GetInvoiceInput,
  CreateInvoiceInput,
  UpdateInvoiceInput,
  DeleteInvoiceInput,
  DuplicateInvoiceInput,
  SendInvoiceEmailInput,
  GetInvoiceTimelineInput,
  DirectDebitInvoiceInput
} from "../schemas/index.js";

/**
 * List invoices with pagination and filters
 */
export async function listInvoices(
  client: FreeAgentApiClient,
  params: ListInvoicesInput
): Promise<string> {
  const queryParams: Record<string, string | number> = {
    page: params.page,
    per_page: params.per_page
  };

  if (params.view) {
    queryParams.view = params.view;
  }

  if (params.contact) {
    // Normalize contact parameter
    queryParams.contact = params.contact.startsWith("http")
      ? params.contact
      : `https://api.freeagent.com/v2/contacts/${params.contact}`;
  }

  if (params.project) {
    // Normalize project parameter
    queryParams.project = params.project.startsWith("http")
      ? params.project
      : `https://api.freeagent.com/v2/projects/${params.project}`;
  }

  const { resolvedUpdatedSince, resolvedSort } = applyChangeDetectionQuery(
    queryParams,
    params,
    { passSortToApi: true }
  );

  const response = await client.get<{ invoices: FreeAgentInvoice[] }>(
    "/invoices",
    queryParams
  );

  const invoices = response.data.invoices || [];
  const pagination = client.parsePaginationHeaders(response.headers, {
    page: params.page,
    perPage: params.per_page,
    returnedCount: invoices.length
  });

  const formattedResponse = formatResponse(
    {
      invoices,
      filters: {
        updated_since: resolvedUpdatedSince ?? null,
        sort: resolvedSort ?? null
      },
      watch: buildWatchMeta(invoices, resolvedUpdatedSince),
      pagination: {
        page: params.page,
        per_page: params.per_page,
        total_count: pagination.totalCount,
        has_more: pagination.hasMore,
        next_page: pagination.nextPage
      }
    },
    params.response_format,
    () => {
      const lines: string[] = ["# FreeAgent Invoices", ""];

      if (resolvedUpdatedSince) {
        lines.push(`Updated since: ${resolvedUpdatedSince}`, "");
      }

      if (params.view) {
        lines.push(`**View**: ${params.view}`, "");
      }

      if (pagination.totalCount !== undefined) {
        lines.push(
          createPaginationMetadata({
            page: params.page,
            perPage: params.per_page,
            totalCount: pagination.totalCount,
            hasMore: pagination.hasMore,
            nextPage: pagination.nextPage
          })
        );
        lines.push("");
      }

      if (invoices.length === 0) {
        lines.push("No invoices found.");
        return lines.join("\n");
      }

      for (const invoice of invoices) {
        const id = extractIdFromUrl(invoice.url);
        const ref = invoice.reference || id;

        lines.push(`## Invoice ${ref} (ID: ${id})`);
        lines.push(`- **Status**: ${invoice.status}`);
        lines.push(`- **Date**: ${formatDate(invoice.dated_on)}`);
        
        if (invoice.due_on) {
          lines.push(`- **Due**: ${formatDate(invoice.due_on)}`);
        }
        
        lines.push(`- **Total**: ${formatCurrency(invoice.total_value, invoice.currency)}`);
        
        if (invoice.due_value && parseFloat(invoice.due_value) > 0) {
          lines.push(`- **Amount Due**: ${formatCurrency(invoice.due_value, invoice.currency)}`);
        }
        
        if (invoice.paid_value && parseFloat(invoice.paid_value) > 0) {
          lines.push(`- **Paid**: ${formatCurrency(invoice.paid_value, invoice.currency)}`);
        }
        
        lines.push(`- **Contact**: ${extractIdFromUrl(invoice.contact)}`);
        lines.push(`- **URL**: ${invoice.url}`);
        lines.push("");
      }

      return lines.join("\n");
    }
  );

  return truncateIfNeeded(formattedResponse, {
    count: invoices.length,
    total: pagination.totalCount
  });
}

/**
 * Get a specific invoice by ID
 */
export async function getInvoice(
  client: FreeAgentApiClient,
  params: GetInvoiceInput
): Promise<string> {
  // Normalize invoice ID
  const endpoint = params.invoice_id.startsWith("http")
    ? params.invoice_id.replace(/^https?:\/\/[^/]+\/v2/, "")
    : `/invoices/${params.invoice_id}`;

  const response = await client.get<{ invoice: FreeAgentInvoice }>(endpoint);
  const invoice = response.data.invoice;

  const formattedResponse = formatResponse(
    { invoice },
    params.response_format,
    () => {
      const id = extractIdFromUrl(invoice.url);
      const ref = invoice.reference || id;

      const lines: string[] = [
        `# Invoice: ${ref}`,
        "",
        `**ID**: ${id}`,
        `**Status**: ${invoice.status}`,
        `**URL**: ${invoice.url}`,
        ""
      ];

      lines.push("## Details");
      lines.push(`- **Date**: ${formatDate(invoice.dated_on)}`);
      
      if (invoice.due_on) {
        lines.push(`- **Due Date**: ${formatDate(invoice.due_on)}`);
      }
      
      if (invoice.payment_terms_in_days) {
        lines.push(`- **Payment Terms**: ${invoice.payment_terms_in_days} days`);
      }
      
      lines.push(`- **Currency**: ${invoice.currency}`);
      
      if (invoice.exchange_rate && invoice.exchange_rate !== "1.0") {
        lines.push(`- **Exchange Rate**: ${invoice.exchange_rate}`);
      }

      lines.push("");
      lines.push("## Amounts");
      lines.push(`- **Net Value**: ${formatCurrency(invoice.net_value, invoice.currency)}`);
      lines.push(`- **Sales Tax**: ${formatCurrency(invoice.sales_tax_value, invoice.currency)}`);
      lines.push(`- **Total Value**: ${formatCurrency(invoice.total_value, invoice.currency)}`);
      
      if (invoice.discount_percent && parseFloat(invoice.discount_percent) > 0) {
        const discountAmount = computeDiscountAmount(invoice.net_value, invoice.discount_percent);
        const amountStr = discountAmount !== null
          ? ` (${formatCurrency(discountAmount.toFixed(2), invoice.currency)} off)`
          : "";
        lines.push(`- **Discount**: ${invoice.discount_percent}%${amountStr}`);
      }
      
      if (invoice.paid_value && parseFloat(invoice.paid_value) > 0) {
        lines.push(`- **Paid**: ${formatCurrency(invoice.paid_value, invoice.currency)}`);
      }
      
      if (invoice.due_value) {
        lines.push(`- **Amount Due**: ${formatCurrency(invoice.due_value, invoice.currency)}`);
      }

      lines.push("");
      lines.push("## Related");
      lines.push(`- **Contact**: ${invoice.contact}`);
      
      if (invoice.project) {
        lines.push(`- **Project**: ${invoice.project}`);
      }

      if (invoice.invoice_items && invoice.invoice_items.length > 0) {
        lines.push("");
        lines.push("## Line Items");
        
        for (const item of invoice.invoice_items) {
          lines.push(`- **${item.description}**`);
          lines.push(`  - Type: ${item.item_type}`);
          lines.push(`  - Quantity: ${item.quantity}`);
          lines.push(`  - Price: ${formatCurrency(item.price, invoice.currency)}`);
          
          const itemTotal = parseFloat(item.quantity) * parseFloat(item.price);
          lines.push(`  - Total: ${formatCurrency(itemTotal.toString(), invoice.currency)}`);
        }
      }

      if (invoice.comments) {
        lines.push("");
        lines.push("## Comments");
        lines.push(invoice.comments);
      }

      if (invoice.created_at || invoice.updated_at) {
        lines.push("");
        lines.push("## Timestamps");
        if (invoice.created_at) {
          lines.push(`- **Created**: ${formatDate(invoice.created_at)}`);
        }
        if (invoice.updated_at) {
          lines.push(`- **Updated**: ${formatDate(invoice.updated_at)}`);
        }
      }

      return lines.join("\n");
    }
  );

  return formattedResponse;
}

function contactLabel(c: FreeAgentContact): string {
  if (c.organisation_name) return c.organisation_name;
  const parts = [c.first_name, c.last_name].filter(Boolean);
  return parts.join(" ") || "Unnamed contact";
}

async function elicitContact(
  client: FreeAgentApiClient,
  ctx: ToolContext
): Promise<string> {
  if (!ctx.clientSupportsElicitation) {
    throw new Error(
      "Missing `contact`. This client does not support MCP elicitation, so please pass a contact URL or ID directly. Call freeagent_list_contacts to find one."
    );
  }

  const response = await client.get<{ contacts: FreeAgentContact[] }>("/contacts", {
    per_page: 20,
    sort: "-updated_at",
  });
  const contacts = response.data.contacts ?? [];
  if (contacts.length === 0) {
    throw new Error(
      "Missing `contact` and no contacts exist in this FreeAgent account. Create a contact first with freeagent_create_contact."
    );
  }

  const result = await ctx.elicit({
    message: "Which contact should this invoice be for?",
    requestedSchema: {
      type: "object",
      properties: {
        contact_url: {
          type: "string",
          title: "Contact",
          description: "Pick a contact to invoice, or choose 'Other' to paste a URL.",
          oneOf: [
            ...contacts.map((c) => ({ const: c.url, title: contactLabel(c) })),
            { const: "__other__", title: "Other (paste a URL below)" },
          ],
        },
        other_url: {
          type: "string",
          title: "Other contact URL",
          description: "Only used if you picked 'Other' above.",
        },
      },
      required: ["contact_url"],
    },
  });

  if (result.action !== "accept" || !result.content) {
    throw new Error(
      `Elicitation ${result.action === "cancel" ? "cancelled" : "declined"}; cannot create the invoice without a contact.`
    );
  }

  const picked = result.content.contact_url;
  if (picked === "__other__") {
    const other = result.content.other_url;
    if (typeof other !== "string" || other.length === 0) {
      throw new Error(
        "'Other' chosen but no URL was provided. Re-run with a concrete contact URL or ID."
      );
    }
    return other;
  }
  if (typeof picked !== "string") {
    throw new Error("Elicitation returned an unexpected contact value.");
  }
  return picked;
}

/**
 * Create a new invoice
 */
export async function createInvoice(
  client: FreeAgentApiClient,
  params: CreateInvoiceInput,
  ctx: ToolContext
): Promise<string> {
  const rawContact =
    params.contact ?? (await elicitContact(client, ctx));

  // Normalize contact URL
  const contact = rawContact.startsWith("http")
    ? rawContact
    : `https://api.freeagent.com/v2/contacts/${rawContact}`;

  const invoiceData: Record<string, unknown> = {
    contact,
    dated_on: params.dated_on,
    currency: params.currency,
    invoice_items: params.invoice_items
  };

  if (params.due_on) {
    invoiceData.due_on = params.due_on;
  }

  if (params.reference) {
    invoiceData.reference = params.reference;
  }

  if (params.comments) {
    invoiceData.comments = params.comments;
  }

  if (params.payment_terms_in_days !== undefined) {
    invoiceData.payment_terms_in_days = params.payment_terms_in_days;
  }

  if (params.discount_percent) {
    invoiceData.discount_percent = params.discount_percent;
  }

  if (params.ec_status) {
    invoiceData.ec_status = params.ec_status;
  }

  if (params.place_of_supply) {
    invoiceData.place_of_supply = params.place_of_supply;
  }

  const response = await client.post<{ invoice: FreeAgentInvoice }>(
    "/invoices",
    { invoice: invoiceData }
  );

  const invoice = response.data.invoice;
  const id = extractIdFromUrl(invoice.url);
  const ref = invoice.reference || id;

  return (
    `✅ Invoice created successfully: ${ref} (ID: ${id})\n\n` +
    `Status: ${invoice.status}\n` +
    `Total: ${formatCurrency(invoice.total_value, invoice.currency)}\n` +
    `URL: ${invoice.url}\n\n` +
    `Note: Invoice is created in Draft status. Use status transition endpoints to mark as Sent.`
  );
}


export async function updateInvoice(
  client: FreeAgentApiClient,
  params: UpdateInvoiceInput
): Promise<string> {
  const { invoice_id, ...fields } = params;
  const body: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) if (v !== undefined) body[k] = v;
  const response = await client.put<{ invoice: FreeAgentInvoice }>(
    resourcePath(invoice_id, "invoices"),
    { invoice: body }
  );
  const invoice = response.data.invoice;
  return `✅ Invoice updated ${extractIdFromUrl(invoice.url)}\n**Status**: ${invoice.status}\n**URL**: ${invoice.url}`;
}

export async function deleteInvoice(
  client: FreeAgentApiClient,
  params: DeleteInvoiceInput
): Promise<string> {
  await client.delete(resourcePath(params.invoice_id, "invoices"));
  return `✅ Invoice deleted: ${params.invoice_id}`;
}

export async function duplicateInvoice(
  client: FreeAgentApiClient,
  params: DuplicateInvoiceInput
): Promise<string> {
  const id = resourceId(params.invoice_id);
  const response = await client.post<{ invoice: FreeAgentInvoice }>(`/invoices/${id}/duplicate`);
  const invoice = response.data.invoice;
  return `✅ Invoice duplicated → ${extractIdFromUrl(invoice.url)} (draft)\n**URL**: ${invoice.url}`;
}

export async function sendInvoiceEmail(
  client: FreeAgentApiClient,
  params: SendInvoiceEmailInput
): Promise<string> {
  const id = resourceId(params.invoice_id);
  const { email, stagedUploadIds } = await buildSendEmailHash({
    to: params.to,
    cc: params.cc,
    subject: params.subject,
    body: params.body,
    from: params.from,
    attachments: params.attachments,
    attach_expense_receipts: params.attach_expense_receipts,
  });
  await client.post(`/invoices/${id}/send_email`, { invoice: { email } });
  await cleanupStagedEmailAttachments(stagedUploadIds);
  return `✅ Invoice email sent for ${params.invoice_id}`;
}

export async function getInvoiceTimeline(
  client: FreeAgentApiClient,
  params: GetInvoiceTimelineInput
): Promise<string> {
  const response = await client.get<Record<string, unknown>>("/invoices/timeline");
  if (params.response_format === ResponseFormat.JSON) return JSON.stringify(response.data, null, 2);
  return `# Invoice Timeline\n\n\`\`\`json\n${JSON.stringify(response.data, null, 2)}\n\`\`\``;
}

export async function directDebitInvoice(
  client: FreeAgentApiClient,
  params: DirectDebitInvoiceInput
): Promise<string> {
  const id = resourceId(params.invoice_id);
  const response = await client.post<Record<string, unknown>>(`/invoices/${id}/direct_debit`);
  return `✅ Direct debit payment initiated for invoice ${params.invoice_id}\n\n\`\`\`json\n${JSON.stringify(response.data, null, 2)}\n\`\`\``;
}
