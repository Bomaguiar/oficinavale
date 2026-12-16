import { describe, expect, it } from "vitest";
import { normalizeVehicle } from "@/lib/customer-vehicles";

describe("saved customer cars", () => {
  it("keeps the car and normalizes the plate for reuse", () => {
    expect(normalizeVehicle(" Renault Clio ", " ab-12-cd ")).toEqual({ name: "Renault Clio", plate: "AB-12-CD" });
  });
  it("allows cars without a number plate", () => {
    expect(normalizeVehicle("Renault Clio", "")).toEqual({ name: "Renault Clio", plate: "" });
  });
  it("requires a car name and rejects unusable plates", () => {
    expect(() => normalizeVehicle(" ", "AB-12-CD")).toThrow();
    expect(() => normalizeVehicle("Clio", "---")).toThrow();
  });
});