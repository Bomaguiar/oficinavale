import { invoiceNumberLabel } from "@/lib/payment-notice";

export type PaymentKind = "van_deposit" | "van_rental" | "service" | "invoice";
export type CalendarPaymentKind = Exclude<PaymentKind, "invoice">;

export type PaidPayment = {
  id: string;
  user_id: string | null;
  kind: string;
  invoice_number: number | null;
  description: string;
  amount_cents: number;
  car: string | null;
  plate: string | null;
  booking_date: string | null;
  paid_at: string;
};

/** Only account-linked garage work belongs in the customer's service history. */
export function serviceHistoryFromPayment(payment: PaidPayment) {
  if (!payment.user_id || (payment.kind !== "service" && payment.kind !== "invoice")) return null;
  const service = payment.kind === "service"
    ? payment.description.match(/^Serviços: (.*?) — \d{4}-\d{2}-\d{2} /)?.[1] ?? payment.description
    : payment.description;
  return {
    customer_id: payment.user_id,
    payment_id: payment.id,
    car: payment.car?.trim() || "Viatura não indicada",
    plate: payment.plate?.trim() || null,
    service,
    service_date: payment.booking_date ?? payment.paid_at.slice(0, 10),
    price: payment.amount_cents / 100,
    notes: `Pago online · Fatura nº ${invoiceNumberLabel(payment.invoice_number)}`,
  };
}

export type CalendarPaymentEvent = {
  summary?: string;
  description?: string;
  extendedProperties?: { private?: Record<string, string | undefined> };
};

/** Replaces this payment's label instead of appending a duplicate on every webhook retry. */
export function calendarPaymentUpdate(
  event: CalendarPaymentEvent,
  payment: { id: string; kind: CalendarPaymentKind; invoice_number: number | null },
) {
  const isDeposit = payment.kind === "van_deposit";
  const label = isDeposit ? "Caução online" : "Pagamento online";
  const paidLine = `${label}: ${isDeposit ? "PAGA" : "PAGO"} — fatura nº ${invoiceNumberLabel(payment.invoice_number)}`;
  const description = (event.description ?? "")
    .split("\n")
    .filter((line) => !line.startsWith(`${label}:`))
    .join("\n")
    .trimEnd();
  const originalSummary = event.summary ?? "Marcação Oficina Vale";
  const cleanSummary = originalSummary.replace(/^✓ (?:PAGO|CAUÇÃO PAGA) — /, "");
  const summary = isDeposit && originalSummary.startsWith("✓ PAGO — ")
    ? originalSummary
    : `✓ ${isDeposit ? "CAUÇÃO PAGA" : "PAGO"} — ${cleanSummary}`;
  const privateProperties = { ...(event.extendedProperties?.private ?? {}) };
  if (isDeposit) {
    privateProperties.depositStatus = "pago";
    privateProperties.depositPaymentId = payment.id;
  } else {
    privateProperties.paymentStatus = "pago";
    privateProperties[`${payment.kind}PaymentId`] = payment.id;
  }
  return {
    summary,
    description: `${description}\n\n${paidLine}`,
    extendedProperties: { private: privateProperties },
  };
}
