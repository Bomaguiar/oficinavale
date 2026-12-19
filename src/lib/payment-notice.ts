import { formatCents } from "@/lib/payment-amounts";

export const invoiceNumberLabel = (n: number | null | undefined): string => (n == null ? "—" : String(n).padStart(4, "0"));

export type PaidNotice = {
  invoiceNumber: number | null;
  customerName: string | null;
  plate: string | null;
  amountCents: number;
  description: string;
};

/** The "payment received" notice always names the customer, the number plate and the invoice number. */
export function paidNoticeEmail(p: PaidNotice): { subject: string; text: string } {
  const no = invoiceNumberLabel(p.invoiceNumber);
  return {
    subject: `Pagamento recebido — fatura nº ${no}`,
    text: [
      `Cliente: ${p.customerName?.trim() || "(sem nome)"}`,
      `Matrícula: ${p.plate?.trim() || "(sem matrícula)"}`,
      `Fatura nº: ${no}`,
      `Valor pago: ${formatCents(p.amountCents)}`,
      "",
      p.description,
    ].join("\n"),
  };
}
