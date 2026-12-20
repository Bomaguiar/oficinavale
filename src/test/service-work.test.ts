import { describe, expect, it } from "vitest";
import { completedWorkUpdate } from "@/lib/service-work";

describe("admin completes planned work", () => {
  it("moves the existing record to completed history with today's Portuguese date", () => {
    expect(completedWorkUpdate(new Date("2026-12-20T19:25:00Z"))).toEqual({
      work_status: "completed", service_date: "2026-12-20",
    });
  });
  it("uses the workshop date during Portuguese summer time", () => {
    expect(completedWorkUpdate(new Date("2026-07-01T23:30:00Z"))).toEqual({
      work_status: "completed", service_date: "2026-07-02",
    });
  });
});