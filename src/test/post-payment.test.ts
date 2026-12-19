import { describe, expect, it } from "vitest";
import { calendarPaymentUpdate, serviceHistoryFromPayment, type PaidPayment } from "@/lib/post-payment";

const paidService: PaidPayment = {
  id: "payment-1",
  user_id: "customer-1",
  kind: "service",
  invoice_number: 12,
  description: "Serviços: Diagnóstico, Serviço Inspeção — 2026-12-21 10:00 — Renault Clio 12-AB-34",
  amount_cents: 17220,
  car: "Renault Clio",
  plate: "12-AB-34",
  booking_date: "2026-12-21",
  paid_at: "2026-12-19T17:00:00.000Z",
};

describe("automatic service history after payment", () => {
  it("adds a paid service to the signed-in customer's history on the booked date", () => {
    expect(serviceHistoryFromPayment(paidService)).toMatchObject({
      customer_id: "customer-1",
      payment_id: "payment-1",
      service: "Diagnóstico, Serviço Inspeção",
      service_date: "2026-12-21",
      price: 172.2,
    });
  });

  it("adds a paid invoice using its saved service and car details", () => {
    const entry = serviceHistoryFromPayment({ ...paidService, kind: "invoice", booking_date: null, description: "SRV-001 — Diagnóstico: 49,20 €" });
    expect(entry).toMatchObject({ service: "SRV-001 — Diagnóstico: 49,20 €", service_date: "2026-12-19", car: "Renault Clio" });
  });

  it("does not add guest payments or van payments to an account history", () => {
    expect(serviceHistoryFromPayment({ ...paidService, user_id: null })).toBeNull();
    expect(serviceHistoryFromPayment({ ...paidService, kind: "van_rental" })).toBeNull();
    expect(serviceHistoryFromPayment({ ...paidService, kind: "van_deposit" })).toBeNull();
  });
});

describe("calendar paid labels", () => {
  it("marks the booking paid without erasing its details", () => {
    const update = calendarPaymentUpdate(
      { summary: "Diagnóstico — Ana", description: "Cliente: Ana", extendedProperties: { private: { type: "servico" } } },
      { id: "payment-1", kind: "service", invoice_number: 12 },
    );
    expect(update.summary).toBe("✓ PAGO — Diagnóstico — Ana");
    expect(update.description).toContain("Cliente: Ana");
    expect(update.description).toContain("Pagamento online: PAGO — fatura nº 0012");
    expect(update.extendedProperties.private).toMatchObject({ type: "servico", paymentStatus: "pago" });
  });

  it("keeps deposit and rental labels separate and does not duplicate them on retry", () => {
    const deposit = calendarPaymentUpdate(
      { summary: "Premium 1 — Ana", description: "Reserva" },
      { id: "payment-1", kind: "van_deposit", invoice_number: 12 },
    );
    const rental = calendarPaymentUpdate(deposit, { id: "payment-2", kind: "van_rental", invoice_number: 13 });
    const retry = calendarPaymentUpdate(rental, { id: "payment-2", kind: "van_rental", invoice_number: 13 });
    expect(retry.summary).toBe("✓ PAGO — Premium 1 — Ana");
    expect(retry.description).toContain("Caução online: PAGA — fatura nº 0012");
    expect(retry.description.match(/Pagamento online: PAGO/g)).toHaveLength(1);
    expect(retry.extendedProperties.private).toMatchObject({ depositStatus: "pago", paymentStatus: "pago" });
  });
});
