import { describe, expect, it } from "vitest";
import { paidNoticeEmail } from "@/lib/payment-notice";

describe("payment received notice", () => {
  it("names the customer, the number plate and the invoice number", () => {
    const n = paidNoticeEmail({ invoiceNumber: 12, customerName: "Ana Silva", plate: "12-AB-34", amountCents: 4920, description: "Diagnóstico" });
    expect(n.subject).toContain("0012");
    expect(n.text).toContain("Cliente: Ana Silva");
    expect(n.text).toContain("Matrícula: 12-AB-34");
    expect(n.text).toContain("Fatura nº: 0012");
  });
  it("says so when the name or plate is unknown", () => {
    const n = paidNoticeEmail({ invoiceNumber: 3, customerName: null, plate: null, amountCents: 5000, description: "Caução" });
    expect(n.text).toContain("Cliente: (sem nome)");
    expect(n.text).toContain("Matrícula: (sem matrícula)");
  });
});
