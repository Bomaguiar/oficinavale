/** Amount rules for online payments. Pure functions so they can be tested. */

/** "49,20 €" -> 4920. Returns null for "desde ..." estimates or text without a price. */
export function parseFixedPriceCents(label: string): number | null {
  if (/desde|a partir|sob consulta|gr[aá]tis/i.test(label)) return null;
  const m = /(\d{1,6})(?:[.,](\d{1,2}))?\s*€/.exec(label);
  if (!m) return null;
  const euros = Number(m[1]);
  const cents = m[2] ? Number(m[2].padEnd(2, "0")) : 0;
  const total = euros * 100 + cents;
  return total > 0 ? total : null;
}

/** Sum of fixed prices, or null when any service has no fixed price. */
export function fixedTotalCents(labels: string[]): number | null {
  if (labels.length === 0) return null;
  let total = 0;
  for (const label of labels) {
    const cents = parseFixedPriceCents(label);
    if (cents == null) return null;
    total += cents;
  }
  return total;
}

export type ExtraKmOption = "none" | "200" | "300";

export type RentalBilling = "hour" | "day";

/** Rental price in cents: hours x hourly rate, or 24-hour days x daily rate, plus the distance fee. */
export function vanRentalCents(
  rate: { rateWeekday: number; rateWeekend: number },
  hours: number,
  weekendOrHoliday: boolean,
  extraKm: ExtraKmOption,
  billing: RentalBilling = "hour",
): number {
  const unitRate = weekendOrHoliday ? rate.rateWeekend : rate.rateWeekday;
  const units = billing === "day" ? hours / 24 : hours;
  const kmFee = extraKm === "300" ? 30 : extraKm === "200" ? 10 : 0;
  return Math.round((units * unitRate + kmFee) * 100);
}

export const formatCents = (cents: number) => `${(cents / 100).toFixed(2).replace(".", ",")} €`;
