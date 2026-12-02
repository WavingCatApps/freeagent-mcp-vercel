import { describe, it, expect } from "vitest";
import {
  PaginationSchema,
  ListContactsInputSchema,
  GetContactInputSchema,
  CreateContactInputSchema,
  CreateInvoiceInputSchema,
  ListExpensesInputSchema,
  ListBankTransactionExplanationsInputSchema,
  AttachmentSchema,
  EmailAttachmentSchema,
  SendInvoiceEmailInputSchema,
  PrepareAttachmentUploadInputSchema,
} from "./index.js";

describe("PaginationSchema", () => {
  it("accepts valid pagination params", () => {
    const result = PaginationSchema.parse({ page: 1, per_page: 25 });
    expect(result.page).toBe(1);
    expect(result.per_page).toBe(25);
  });

  it("provides defaults when omitted", () => {
    const result = PaginationSchema.parse({});
    expect(result.page).toBe(1);
    expect(result.per_page).toBe(25);
  });

  it("rejects page < 1", () => {
    expect(() => PaginationSchema.parse({ page: 0 })).toThrow();
  });

  it("rejects per_page > 100", () => {
    expect(() => PaginationSchema.parse({ per_page: 101 })).toThrow();
  });

  it("rejects non-integer page", () => {
    expect(() => PaginationSchema.parse({ page: 1.5 })).toThrow();
  });
});

describe("ListContactsInputSchema", () => {
  it("accepts minimal input with defaults", () => {
    const result = ListContactsInputSchema.parse({});
    expect(result.page).toBe(1);
    expect(result.per_page).toBe(25);
    expect(result.response_format).toBe("markdown");
  });

  it("accepts valid sort field", () => {
    const result = ListContactsInputSchema.parse({ sort: "first_name" });
    expect(result.sort).toBe("first_name");
  });

  it("rejects invalid sort field", () => {
    expect(() => ListContactsInputSchema.parse({ sort: "invalid" })).toThrow();
  });

  it("rejects extra fields (strict mode)", () => {
    expect(() =>
      ListContactsInputSchema.parse({ unknown_field: "value" })
    ).toThrow();
  });
});

describe("GetContactInputSchema", () => {
  it("accepts numeric ID string", () => {
    const result = GetContactInputSchema.parse({ contact_id: "12345" });
    expect(result.contact_id).toBe("12345");
  });

  it("accepts full URL as ID", () => {
    const result = GetContactInputSchema.parse({
      contact_id: "https://api.freeagent.com/v2/contacts/12345",
    });
    expect(result.contact_id).toContain("12345");
  });

  it("rejects empty ID", () => {
    expect(() => GetContactInputSchema.parse({ contact_id: "" })).toThrow();
  });
});

describe("CreateContactInputSchema", () => {
  it("accepts contact with organisation name", () => {
    const result = CreateContactInputSchema.parse({
      organisation_name: "Acme Ltd",
    });
    expect(result.organisation_name).toBe("Acme Ltd");
  });

  it("accepts contact with name fields", () => {
    const result = CreateContactInputSchema.parse({
      first_name: "John",
      last_name: "Doe",
      email: "john@example.com",
    });
    expect(result.first_name).toBe("John");
    expect(result.email).toBe("john@example.com");
  });

  it("rejects invalid email", () => {
    expect(() =>
      CreateContactInputSchema.parse({ email: "not-an-email" })
    ).toThrow();
  });
});

describe("CreateInvoiceInputSchema", () => {
  it("accepts valid invoice with line items", () => {
    const result = CreateInvoiceInputSchema.parse({
      contact: "12345",
      dated_on: "2024-01-15",
      invoice_items: [
        {
          item_type: "Hours",
          description: "Consulting",
          price: "100.00",
          quantity: "8",
        },
      ],
    });
    expect(result.contact).toBe("12345");
    expect(result.currency).toBe("GBP"); // default
    expect(result.invoice_items).toHaveLength(1);
  });

  it("rejects invalid date format", () => {
    expect(() =>
      CreateInvoiceInputSchema.parse({
        contact: "12345",
        dated_on: "15/01/2024",
        invoice_items: [
          { item_type: "Hours", description: "x", price: "1", quantity: "1" },
        ],
      })
    ).toThrow();
  });

  it("rejects empty invoice items", () => {
    expect(() =>
      CreateInvoiceInputSchema.parse({
        contact: "12345",
        dated_on: "2024-01-15",
        invoice_items: [],
      })
    ).toThrow();
  });
});

describe("ListExpensesInputSchema", () => {
  it("validates date filters format", () => {
    const result = ListExpensesInputSchema.parse({
      from_date: "2024-01-01",
      to_date: "2024-01-31",
    });
    expect(result.from_date).toBe("2024-01-01");
    expect(result.to_date).toBe("2024-01-31");
  });

  it("rejects invalid date format", () => {
    expect(() =>
      ListExpensesInputSchema.parse({ from_date: "01-01-2024" })
    ).toThrow();
  });
});

describe("ListBankTransactionExplanationsInputSchema", () => {
  it("accepts ISO updated_since and optional bank_account", () => {
    const result = ListBankTransactionExplanationsInputSchema.parse({
      updated_since: "2026-12-02T06:00:00Z",
      include_bank_transaction: true,
      sort: "-updated_at",
    });
    expect(result.updated_since).toBe("2026-12-02T06:00:00Z");
    expect(result.bank_account).toBeUndefined();
    expect(result.include_bank_transaction).toBe(true);
  });

  it("rejects a date-only updated_since", () => {
    expect(() =>
      ListBankTransactionExplanationsInputSchema.parse({ updated_since: "2026-12-02" })
    ).toThrow();
  });

  it("accepts days_back", () => {
    const result = ListBankTransactionExplanationsInputSchema.parse({ days_back: 14 });
    expect(result.days_back).toBe(14);
  });
});

describe("AttachmentSchema", () => {
  it("accepts inline data", () => {
    const result = AttachmentSchema.parse({
      data: "abc123",
      file_name: "r.pdf",
      content_type: "application/pdf",
    });
    expect(result.data).toBe("abc123");
    expect(result.upload_id).toBeUndefined();
  });

  it("accepts upload_id without data or file metadata", () => {
    const result = AttachmentSchema.parse({
      upload_id: "jwt-token",
    });
    expect(result.upload_id).toBe("jwt-token");
  });

  it("accepts a local path without file metadata", () => {
    const result = AttachmentSchema.parse({
      path: "/tmp/receipts/taxi.pdf",
    });
    expect(result.path).toContain("taxi.pdf");
  });

  it("rejects non-receipt MIME types", () => {
    expect(() =>
      AttachmentSchema.parse({
        data: "Y3N2",
        file_name: "testFile.csv",
        content_type: "text/csv",
      })
    ).toThrow();
  });
});

describe("EmailAttachmentSchema", () => {
  it("accepts broader MIME types used by FreeAgent email attachments", () => {
    const result = EmailAttachmentSchema.parse({
      data: "Y3N2",
      file_name: "testFile.csv",
      content_type: "text/csv",
    });
    expect(result.content_type).toBe("text/csv");
  });
});

describe("SendInvoiceEmailInputSchema", () => {
  it("accepts attachments and attach_expense_receipts", () => {
    const result = SendInvoiceEmailInputSchema.parse({
      invoice_id: "990",
      to: "customer@example.com",
      attachments: [{ data: "Y3N2", file_name: "testFile.csv", content_type: "text/csv" }],
      attach_expense_receipts: true,
    });
    expect(result.attach_expense_receipts).toBe(true);
    expect(result.attachments).toHaveLength(1);
  });
});

describe("PrepareAttachmentUploadInputSchema", () => {
  it("accepts a valid prepare request", () => {
    const result = PrepareAttachmentUploadInputSchema.parse({
      file_name: "receipt.png",
      content_type: "image/png",
      size: 1024,
    });
    expect(result.size).toBe(1024);
    expect(result.response_format).toBe("markdown");
  });

  it("rejects sizes over 5MB", () => {
    expect(() =>
      PrepareAttachmentUploadInputSchema.parse({
        file_name: "big.pdf",
        content_type: "application/pdf",
        size: 5 * 1024 * 1024 + 1,
      })
    ).toThrow();
  });
});
