/** Completing work changes its existing record, never creates another history entry. */
export function completedWorkUpdate(today: Date) {
  const service_date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Lisbon", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(today);
  return { work_status: "completed" as const, service_date };
}