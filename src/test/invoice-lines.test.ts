import { describe, expect, it } from "vitest";
import { invoiceDescription, invoiceTotalCents, suggestedInvoiceAmount } from "@/lib/invoice-lines";

describe("admin invoice services", () => {
  it("fills the selected package price including IVA", () => {
    expect(suggestedInvoiceAmount("49,20 €")).toBe("49,20");
  });
  it("provides a starting price for estimates and leaves unknown prices blank", () => {
    expect(suggestedInvoiceAmount("desde 349,90 €")).toBe("349,90");
    expect(suggestedInvoiceAmount("Sob consulta")).toBe("");
  });
  it("adds multiple services without adding IVA again", () => {
    expect(invoiceTotalCents([
      { packageId: "1", sku: "SRV-001", name: "Diagnóstico", amount: "49,20" },
      { packageId: "2", sku: "SRV-002", name: "Faróis", amount: "61,50" },
    ])).toBe(11070);
  });
  it("uses the admin-confirmed amount", () => {
    expect(invoiceTotalCents([{ packageId: "1", sku: "SRV-001", name: "Revisão", amount: "210.50" }])).toBe(21050);
  });
  it("rejects missing services, missing amounts and negative amounts", () => {
    expect(invoiceTotalCents([])).toBeNull();
    expect(invoiceTotalCents([{ packageId: "", sku: "", name: "", amount: "10" }])).toBeNull();
    expect(invoiceTotalCents([{ packageId: "1", sku: "", name: "Revisão", amount: "" }])).toBeNull();
    expect(invoiceTotalCents([{ packageId: "1", sku: "", name: "Revisão", amount: "-10" }])).toBeNull();
  });
  it("keeps every service SKU, name and price in the invoice", () => {
    expect(invoiceDescription("Clio", [{ packageId: "1", sku: "SRV-001", name: "Diagnóstico", amount: "49,20" }])).toBe("Clio\nSRV-001 — Diagnóstico: 49,20 €");
  });
});