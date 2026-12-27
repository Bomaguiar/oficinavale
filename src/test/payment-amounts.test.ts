import { describe, expect, it } from "vitest";
import { fixedTotalCents, parseFixedPriceCents, vanRentalCents } from "@/lib/payment-amounts";

describe("service prices", () => {
  it("reads a fixed price with IVA included", () => {
    expect(parseFixedPriceCents("49,20 €")).toBe(4920);
    expect(parseFixedPriceCents("123,00 €")).toBe(12300);
  });
  it("does not charge online for 'desde' estimates", () => {
    expect(parseFixedPriceCents("desde 189,90 €")).toBeNull();
    expect(fixedTotalCents(["49,20 €", "desde 349,90 €"])).toBeNull();
  });
  it("adds up fixed-price services", () => {
    expect(fixedTotalCents(["49,20 €", "61,50 €"])).toBe(11070);
  });
});

describe("van rental", () => {
  const economica = { rateWeekday: 10, rateWeekend: 12.5 };
  it("charges the hourly rate for the 3h minimum", () => {
    expect(vanRentalCents(economica, 3, false, "none")).toBe(3000);
  });
  it("uses the weekend and holiday rate", () => {
    expect(vanRentalCents(economica, 3, true, "none")).toBe(3750);
  });
  it("adds the one-time distance fee", () => {
    expect(vanRentalCents(economica, 3, false, "200")).toBe(4000);
    expect(vanRentalCents(economica, 3, false, "300")).toBe(6000);
  });
  it("charges the compact van €10 per hour, including weekends", () => {
    const compact = { rateWeekday: 10, rateWeekend: 10 };
    expect(vanRentalCents(compact, 3, false, "none")).toBe(3000);
    expect(vanRentalCents(compact, 3, true, "none")).toBe(3000);
  });
  it("charges the 7-seat car for each 24-hour day", () => {
    const sevenSeats = { rateWeekday: 75, rateWeekend: 75 };
    expect(vanRentalCents(sevenSeats, 24, false, "none", "day")).toBe(7500);
    expect(vanRentalCents(sevenSeats, 48, true, "none", "day")).toBe(15000);
  });
  it("adds the distance fee to a daily rental", () => {
    const sevenSeats = { rateWeekday: 75, rateWeekend: 75 };
    expect(vanRentalCents(sevenSeats, 24, false, "200", "day")).toBe(8500);
    expect(vanRentalCents(sevenSeats, 24, false, "300", "day")).toBe(10500);
  });
});
