import { formatCents, parseFixedPriceCents } from "@/lib/payment-amounts";

export type InvoiceLine = { packageId: string; sku: string; name: string; amount: string };

/** Estimates are starting amounts for the admin to confirm, not fixed booking prices. */
export function suggestedInvoiceAmount(label: string): string {
  const cents = parseFixedPriceCents(label.replace(/desde|a partir(?: de)?/gi, ""));
  return cents == null ? "" : (cents / 100).toFixed(2).replace(".", ",");
}

export function invoiceLineCents(amount: string): number | null {
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(amount.trim())) return null;
  const cents = Math.round(Number(amount.trim().replace(",", ".")) * 100);
  return Number.isSafeInteger(cents) && cents >= 0 ? cents : null;
}

export function invoiceTotalCents(lines: InvoiceLine[]): number | null {
  if (!lines.length) return null;
  let total = 0;
  for (const line of lines) {
    const cents = invoiceLineCents(line.amount);
    if (!line.name.trim() || cents == null) return null;
    total += cents;
  }
  return Number.isSafeInteger(total) ? total : null;
}

/** Snapshot names, SKUs and prices so later package edits do not change an invoice. */
export function invoiceDescription(title: string, lines: InvoiceLine[]): string {
  return [title.trim(), ...lines.map((line) => `${line.sku ? `${line.sku} — ` : ""}${line.name.trim()}: ${formatCents(invoiceLineCents(line.amount) ?? 0)}`)].filter(Boolean).join("\n");
}