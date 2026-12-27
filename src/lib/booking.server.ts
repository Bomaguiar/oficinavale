import { calendarPaymentUpdate, type CalendarPaymentEvent, type CalendarPaymentKind } from "@/lib/post-payment";
import { calendarDayRentalCents, calendarDaysInclusive, vanRentalCents, type RentalBilling } from "@/lib/payment-amounts";

const CAL_GW = "https://connector-gateway.lovable.dev/google_calendar/calendar/v3";
const SHEETS_GW = "https://connector-gateway.lovable.dev/google_sheets/v4";
const CALENDAR_ID = "primary";
const SPREADSHEET_ID = "1G7Z0V7P1nAIpeouAYU5p2b5OVT1g5DNuC9AaoDE9tc8";
const TZ = "Europe/Lisbon";

// Max simultaneous garage-service bookings for the same hour.
export const GARAGE_CAPACITY = 4;
const GARAGE_OPEN_MIN = 9 * 60;
const GARAGE_CLOSE_MIN = 18 * 60;
const GARAGE_BOOKING_DURATION_MIN = 60;
const GARAGE_SLOT_STEP_MIN = 30;
// Google Calendar colorId for garage-service events (Tangerine).
const GARAGE_COLOR_ID = "6";
// Per-van colorIds so each rental unit is visually distinct on the calendar.
const VAN_COLOR_IDS: Record<string, string> = {
  "Premium 1": "9",     // Blueberry
  "Económica 1": "10",  // Basil
  "Económica 2": "5",   // Banana
  "Compacta 1": "2",    // Sage
  "7 Lugares 1": "3",   // Grape
};

export type BookingInput = {
  service: string;
  name: string;
  phone: string;
  email?: string;
  car: string;
  plate: string;
  dateISO: string; // YYYY-MM-DD
  time: string; // HH:MM
  dateLabel: string;
};

export type BookingResult =
  | { ok: true; eventCreated: boolean; eventLink: string; eventId: string }
  | { ok: false; error: "slot_taken" | "missing_keys" | "invalid" | "calendar_error"; availableSlots?: string[] };

type CalendarEvent = {
  status?: string;
  summary?: string;
  description?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  extendedProperties?: { private?: Record<string, string | undefined> };
};

function tzOffset(date: Date, tz: string): string {
  const dtf = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "longOffset" });
  const part = dtf.formatToParts(date).find((p) => p.type === "timeZoneName")?.value ?? "GMT+00:00";
  const m = part.match(/GMT([+-]\d{2}:\d{2})/);
  return m ? m[1] : "+00:00";
}

function addHour(time: string): string {
  const [h, m] = time.split(":").map(Number);
  const end = (h + 1) % 24;
  return `${String(end).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function timeToMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

function minutesToTime(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function addMinutesLocal(dateISO: string, time: string, minutes: number) {
  const base = new Date(`${dateISO}T${time}:00Z`);
  const next = new Date(base.getTime() + minutes * 60 * 1000);
  const nextDateISO = next.toISOString().slice(0, 10);
  const nextTime = next.toISOString().slice(11, 16);
  return {
    dateISO: nextDateISO,
    time: nextTime,
    dateTime: `${nextDateISO}T${nextTime}:00`,
  };
}

function isWeekday(dateISO: string): boolean {
  const day = new Date(`${dateISO}T12:00:00Z`).getUTCDay();
  return day !== 0 && day !== 6;
}

function isValidGarageSlot(dateISO: string, time: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO) || !/^\d{2}:\d{2}$/.test(time)) return false;
  if (!isWeekday(dateISO)) return false;
  const startMin = timeToMinutes(time);
  return startMin >= GARAGE_OPEN_MIN && startMin + GARAGE_BOOKING_DURATION_MIN <= GARAGE_CLOSE_MIN;
}

function isPastSlot(dateISO: string, time: string): boolean {
  const nowParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());
  const get = (type: string) => nowParts.find((p) => p.type === type)?.value ?? "00";
  const today = `${get("year")}-${get("month")}-${get("day")}`;
  if (dateISO < today) return true;
  if (dateISO > today) return false;
  return timeToMinutes(time) <= Number(get("hour")) * 60 + Number(get("minute"));
}

async function listCalendarEvents(
  timeMin: string,
  timeMax: string,
  calHeaders: Record<string, string>,
  privateExtendedProperty?: string,
): Promise<CalendarEvent[]> {
  const params = new URLSearchParams({
    singleEvents: "true",
    orderBy: "startTime",
    timeMin,
    timeMax,
    maxResults: "2500",
  });
  if (privateExtendedProperty) params.set("privateExtendedProperty", privateExtendedProperty);
  const url = `${CAL_GW}/calendars/${encodeURIComponent(CALENDAR_ID)}/events?${params.toString()}`;
  const res = await fetch(url, { headers: calHeaders });
  if (!res.ok) throw new Error(`Calendar list failed: ${res.status} ${await res.text()}`);
  const data = (await res.json()) as { items?: CalendarEvent[] };
  return (data.items ?? []).filter((event) => event.status !== "cancelled");
}

function isVanRentalEvent(event: CalendarEvent): boolean {
  const privateProps = event.extendedProperties?.private ?? {};
  if (privateProps.type === "aluguer" || privateProps.van || privateProps.tier) return true;
  const text = `${event.summary ?? ""}\n${event.description ?? ""}`.toLowerCase();
  return text.includes("aluguer") || text.includes("carrinha");
}

function garageServiceWindows(events: CalendarEvent[], dateISO: string): VanBusy[] {
  return events
    .filter((event) => event.start?.dateTime && event.end?.dateTime && !isVanRentalEvent(event))
    .map((event) => ({
      startMin: minutesInTz(event.start!.dateTime!, dateISO),
      endMin: minutesInTz(event.end!.dateTime!, dateISO),
    }))
    .filter((window) => window.endMin > window.startMin);
}

function countOverlapping(windows: VanBusy[], startMin: number, endMin: number): number {
  return windows.filter((window) => window.startMin < endMin && window.endMin > startMin).length;
}

export async function createBooking(d: BookingInput): Promise<BookingResult> {
  const lovableKey = process.env.LOVABLE_API_KEY;
  const calKey = process.env.GOOGLE_CALENDAR_API_KEY;
  const sheetsKey = process.env.GOOGLE_SHEETS_API_KEY;
  if (!lovableKey || !calKey || !sheetsKey) {
    return { ok: false, error: "missing_keys" };
  }

  if (!isValidGarageSlot(d.dateISO, d.time) || isPastSlot(d.dateISO, d.time)) {
    return { ok: false, error: "invalid" };
  }

  const endTime = addHour(d.time);
  const startLocal = `${d.dateISO}T${d.time}:00`;
  const endLocal = `${d.dateISO}T${endTime}:00`;
  const refDate = new Date(`${startLocal}Z`);
  const offset = tzOffset(refDate, TZ);
  const timeMin = `${startLocal}${offset}`;
  const timeMax = `${endLocal}${offset}`;

  const calHeaders = {
    Authorization: `Bearer ${lovableKey}`,
    "X-Connection-Api-Key": calKey,
    "Content-Type": "application/json",
  };

  // 1. Check garage-service availability. The garage can host up to
  //    GARAGE_CAPACITY concurrent services in the same hour. Van rental
  //    events are ignored — they live on the same calendar but are a
  //    separate resource (tagged with extendedProperties.private.type=aluguer).
  try {
    const events = await listCalendarEvents(timeMin, timeMax, calHeaders);
    const startMin = timeToMinutes(d.time);
    const serviceCount = countOverlapping(
      garageServiceWindows(events, d.dateISO),
      startMin,
      startMin + GARAGE_BOOKING_DURATION_MIN,
    );
    if (serviceCount >= GARAGE_CAPACITY) {
      const availability = await getGarageAvailableSlots(d.dateISO);
      return {
        ok: false,
        error: "slot_taken",
        availableSlots: availability.ok ? availability.availableSlots : undefined,
      };
    }
  } catch {
    return { ok: false, error: "calendar_error" };
  }

  // 2. Create the calendar event and invite the customer when email is provided.
  let eventLink = "";
  let eventId = "";
  try {
    const ev = await fetch(`${CAL_GW}/calendars/${encodeURIComponent(CALENDAR_ID)}/events?sendUpdates=all`, {
      method: "POST",
      headers: calHeaders,
      body: JSON.stringify({
        summary: `${d.service} — ${d.name}`,
        description: `Marcação Oficina Vale\nServiço: ${d.service}\nCliente: ${d.name}\nTelefone: ${d.phone}${d.email ? `\nEmail: ${d.email}` : ""}\nViatura: ${d.car}\nMatrícula: ${d.plate}`,
        start: { dateTime: startLocal, timeZone: TZ },
        end: { dateTime: endLocal, timeZone: TZ },
        colorId: GARAGE_COLOR_ID,
        extendedProperties: { private: { type: "servico" } },
        attendees: d.email ? [{ email: d.email }] : undefined,
      }),
    });
    if (!ev.ok) return { ok: false, error: "calendar_error" };
    const evData = (await ev.json()) as { id?: string; htmlLink?: string };
    eventLink = evData.htmlLink ?? "";
    eventId = evData.id ?? "";
  } catch {
    return { ok: false, error: "calendar_error" };
  }

  // 3. Log the customer / inquiry in the spreadsheet
  try {
    const row = [
      new Date().toLocaleString("pt-PT", { timeZone: TZ }),
      d.name,
      d.phone,
      d.car,
      d.plate,
      d.service,
      d.dateLabel,
      d.time,
      d.email ?? "",
      "",
      eventLink,
    ];
    await fetch(
      `${SHEETS_GW}/spreadsheets/${SPREADSHEET_ID}/values/Clientes!A:K:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${lovableKey}`,
          "X-Connection-Api-Key": sheetsKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ values: [row] }),
      },
    );
  } catch {
    // non-fatal
  }

  return { ok: true, eventCreated: !!eventLink, eventLink, eventId };
}

export async function getGarageAvailableSlots(
  dateISO: string,
): Promise<
  | { ok: true; availableSlots: string[]; fullSlots: string[]; capacity: number }
  | { ok: false; error: "missing_keys" | "invalid" | "calendar_error" }
> {
  const lovableKey = process.env.LOVABLE_API_KEY;
  const calKey = process.env.GOOGLE_CALENDAR_API_KEY;
  if (!lovableKey || !calKey) return { ok: false, error: "missing_keys" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO) || !isWeekday(dateISO)) {
    return { ok: false, error: "invalid" };
  }

  const offset = tzOffset(new Date(`${dateISO}T00:00:00Z`), TZ);
  const timeMin = `${dateISO}T00:00:00${offset}`;
  const timeMax = `${dateISO}T23:59:59${offset}`;
  const calHeaders = {
    Authorization: `Bearer ${lovableKey}`,
    "X-Connection-Api-Key": calKey,
    "Content-Type": "application/json",
  };

  try {
    const events = await listCalendarEvents(timeMin, timeMax, calHeaders);
    const windows = garageServiceWindows(events, dateISO);
    const availableSlots: string[] = [];
    const fullSlots: string[] = [];

    for (
      let startMin = GARAGE_OPEN_MIN;
      startMin + GARAGE_BOOKING_DURATION_MIN <= GARAGE_CLOSE_MIN;
      startMin += GARAGE_SLOT_STEP_MIN
    ) {
      const slot = minutesToTime(startMin);
      if (isPastSlot(dateISO, slot)) continue;
      const count = countOverlapping(windows, startMin, startMin + GARAGE_BOOKING_DURATION_MIN);
      if (count >= GARAGE_CAPACITY) fullSlots.push(slot);
      else availableSlots.push(slot);
    }

    return { ok: true, availableSlots, fullSlots, capacity: GARAGE_CAPACITY };
  } catch {
    return { ok: false, error: "calendar_error" };
  }
}

// ============= Aluguer de Carrinhas (Van Rental) =============

export const VAN_TIERS = ["premium", "economica", "compacta", "sete_lugares"] as const;
export type VanTier = (typeof VAN_TIERS)[number];

// Physical units per tier — each tracked as its own key on the calendar event.
export const TIER_UNITS: Record<VanTier, string[]> = {
  premium: ["Premium 1"],
  economica: ["Económica 1", "Económica 2"],
  compacta: ["Compacta 1"],
  sete_lugares: ["7 Lugares 1"],
};

export const TIER_INFO: Record<
  VanTier,
  {
    label: string;
    rateWeekday: number;
    rateWeekend: number;
    deposit: number;
    billing: RentalBilling;
    ac: boolean | null;
    dims: { length: string; width: string; height: string } | null;
    model: string;
    seats?: number;
  }
> = {
  premium: {
    label: "Premium (Carrinha Nova)",
    rateWeekday: 15,
    rateWeekend: 15,
    deposit: 300,
    billing: "hour",
    ac: true,
    dims: { length: "3,70 m", width: "1,75 m", height: "1,90 m" },
    model: "Renault Master — caixa de carga",
  },
  economica: {
    label: "Económica (Low cost)",
    rateWeekday: 10,
    rateWeekend: 12.5,
    deposit: 200,
    billing: "hour",
    ac: false,
    dims: { length: "3,10 m", width: "1,75 m", height: "1,90 m" },
    model: "Renault Master — caixa de carga",
  },
  compacta: {
    label: "Compacta (Caixa Pequena)",
    rateWeekday: 10,
    rateWeekend: 10,
    deposit: 200,
    billing: "hour",
    ac: null,
    dims: { length: "1,85 m", width: "1,30 m", height: "1,20 m" },
    model: "Carrinha compacta — caixa de carga",
  },
  sete_lugares: {
    label: "Automóvel 7 Lugares",
    rateWeekday: 75,
    rateWeekend: 75,
    deposit: 300,
    billing: "day",
    ac: null,
    dims: null,
    model: "Automóvel de 7 lugares",
    seats: 7,
  },
};

export const VAN_MIN_HOURS = 3;
export const VAN_MAX_HOURS = 12;
export const VAN_MIN_DAYS = 1;
export const VAN_MAX_DAYS = 7;

// Portuguese national holidays (fixed dates). Movable holidays are omitted; adjust as needed.
const PT_HOLIDAYS_MMDD = new Set([
  "01-01","04-25","05-01","06-10","08-15","10-05","11-01","12-01","12-08","12-25",
]);

export function isWeekendOrHoliday(dateISO: string): boolean {
  const d = new Date(`${dateISO}T12:00:00Z`);
  const dow = d.getUTCDay(); // 0 Sun, 6 Sat
  if (dow === 0 || dow === 6) return true;
  const mmdd = dateISO.slice(5);
  return PT_HOLIDAYS_MMDD.has(mmdd);
}

export async function loadVanRate(tier: VanTier) {
  const info = TIER_INFO[tier];
  try {
    const { supabase } = await import("@/integrations/supabase/client");
    const { data } = await supabase
      .from("van_rates")
      .select("rate_weekday, rate_weekend, deposit")
      .eq("tier", tier)
      .maybeSingle();
    if (data) {
      return { rateWeekday: Number(data.rate_weekday), rateWeekend: Number(data.rate_weekend), deposit: Number(data.deposit) };
    }
  } catch (e) {
    console.error("van rate lookup failed", e);
  }
  return { rateWeekday: info.rateWeekday, rateWeekend: info.rateWeekend, deposit: info.deposit };
}

export type ExtraKm = "none" | "200" | "300";

export function vanPrice(
  tier: VanTier,
  hours: number,
  dateISO: string,
  extraKm: ExtraKm,
  returnDateISO?: string,
): number {
  const info = TIER_INFO[tier];
  if (info.billing === "day") {
    return returnDateISO ? (calendarDayRentalCents(info, dateISO, returnDateISO, extraKm) ?? 0) / 100 : 0;
  }
  return vanRentalCents(info, hours, isWeekendOrHoliday(dateISO), extraKm) / 100;
}

export type VanBookingInput = {
  tier: VanTier;
  name: string;
  phone: string;
  email?: string;
  dateISO: string;
  startTime: string;
  hours: number;
  returnDateISO?: string;
  returnTime?: string;
  extraKm: ExtraKm;
  dateLabel: string;
};

export type VanBookingResult =
  | {
      ok: true;
      eventCreated: boolean;
      eventLink: string;
      eventId: string;
      price: number;
      deposit: number;
      endTime: string;
      vanLabel: string;
    }
  | { ok: false; error: "slot_taken" | "missing_keys" | "invalid" };

async function listBusyUnits(
  units: string[],
  timeMin: string,
  timeMax: string,
  calHeaders: Record<string, string>,
): Promise<Set<string>> {
  const busy = new Set<string>();
  await Promise.all(
    units.map(async (unit) => {
      try {
        const url =
          `${CAL_GW}/calendars/${encodeURIComponent(CALENDAR_ID)}/events` +
          `?singleEvents=true&timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(timeMax)}` +
          `&privateExtendedProperty=${encodeURIComponent(`van=${unit}`)}`;
        const res = await fetch(url, { headers: calHeaders });
        if (!res.ok) return;
        const data = (await res.json()) as { items?: unknown[] };
        if ((data.items?.length ?? 0) > 0) busy.add(unit);
      } catch {
        // ignore
      }
    }),
  );
  return busy;
}

export async function createVanBooking(d: VanBookingInput): Promise<VanBookingResult> {
  const lovableKey = process.env.LOVABLE_API_KEY;
  const calKey = process.env.GOOGLE_CALENDAR_API_KEY;
  const sheetsKey = process.env.GOOGLE_SHEETS_API_KEY;
  if (!lovableKey || !calKey || !sheetsKey) return { ok: false, error: "missing_keys" };
  if (!VAN_TIERS.includes(d.tier)) return { ok: false, error: "invalid" };
  const info = TIER_INFO[d.tier];
  const dailyDays = info.billing === "day" && d.returnDateISO
    ? calendarDaysInclusive(d.dateISO, d.returnDateISO)
    : null;
  if (info.billing === "day") {
    if (d.hours !== 24 || dailyDays == null || dailyDays < VAN_MIN_DAYS || dailyDays > VAN_MAX_DAYS || !d.returnTime || !/^\d{2}:\d{2}$/.test(d.returnTime)) {
      return { ok: false, error: "invalid" };
    }
  } else if (!Number.isInteger(d.hours) || d.hours < VAN_MIN_HOURS || d.hours > VAN_MAX_HOURS) {
    return { ok: false, error: "invalid" };
  }
  const durationLabel = info.billing === "day" && dailyDays !== null
    ? `${dailyDays} ${dailyDays === 1 ? "dia" : "dias"}`
    : `${d.hours}h`;

  const start = new Date(`${d.dateISO}T${d.startTime}:00Z`);
  const hourlyEnd = new Date(start.getTime() + d.hours * 3600 * 1000);
  const startLocal = `${d.dateISO}T${d.startTime}:00`;
  const endISODate = info.billing === "day" ? d.returnDateISO! : hourlyEnd.toISOString().slice(0, 10);
  const endTime = info.billing === "day" ? d.returnTime! : hourlyEnd.toISOString().slice(11, 16);
  const endLocal = `${endISODate}T${endTime}:00`;
  if (new Date(`${endLocal}Z`).getTime() <= start.getTime()) return { ok: false, error: "invalid" };

  const offset = tzOffset(new Date(`${startLocal}Z`), TZ);
  const timeMin = `${startLocal}${offset}`;
  const endOffset = tzOffset(new Date(`${endLocal}Z`), TZ);
  const timeMax = `${endLocal}${endOffset}`;

  const calHeaders = {
    Authorization: `Bearer ${lovableKey}`,
    "X-Connection-Api-Key": calKey,
    "Content-Type": "application/json",
  };

  const units = TIER_UNITS[d.tier];
  const busy = await listBusyUnits(units, timeMin, timeMax, calHeaders);
  const freeUnit = units.find((u) => !busy.has(u));
  if (!freeUnit) return { ok: false, error: "slot_taken" };

  const live = await loadVanRate(d.tier);
  const price = info.billing === "day"
    ? (calendarDayRentalCents(live, d.dateISO, d.returnDateISO!, d.extraKm) ?? 0) / 100
    : vanRentalCents(live, d.hours, isWeekendOrHoliday(d.dateISO), d.extraKm) / 100;
  const deposit = live.deposit;
  const kmLabel =
    d.extraKm === "300" ? "Sim, acima de 300 km (+30€)"
    : d.extraKm === "200" ? "Sim, acima de 200 km (+10€)"
    : "Não";

  let eventLink = "";
  let eventId = "";
  try {
    const ev = await fetch(
      `${CAL_GW}/calendars/${encodeURIComponent(CALENDAR_ID)}/events?sendUpdates=all`,
      {
        method: "POST",
        headers: calHeaders,
        body: JSON.stringify({
          summary: `${freeUnit} — ${d.name}`,
          description: `Aluguer ${info.label}\nUnidade: ${freeUnit}\nCliente: ${d.name}\nTelefone: ${d.phone}${d.email ? `\nEmail: ${d.email}` : ""}\nDuração: ${durationLabel}\nKm extra: ${kmLabel}\nValor estimado: ${price}€\nCaução: ${deposit}€\n\nDocumentos (WhatsApp ou email): Cartão de Cidadão ou Passaporte, Carta de Condução, Comprovativo de Morada.\n\nA reserva vai ser confirmada pela oficina.`,
          start: { dateTime: startLocal, timeZone: TZ },
          end: { dateTime: endLocal, timeZone: TZ },
          colorId: VAN_COLOR_IDS[freeUnit],
          extendedProperties: { private: { van: freeUnit, tier: d.tier, type: "aluguer" } },
          attendees: d.email ? [{ email: d.email }] : undefined,
        }),
      },
    );
    if (ev.ok) {
      const evData = (await ev.json()) as { id?: string; htmlLink?: string };
      eventLink = evData.htmlLink ?? "";
      eventId = evData.id ?? "";
    }
  } catch {
    // non-fatal
  }

  try {
    const row = [
      new Date().toLocaleString("pt-PT", { timeZone: TZ }),
      d.name,
      d.phone,
      freeUnit,
      d.email ?? "",
      `Aluguer ${info.label}`,
      d.dateLabel,
      `${d.startTime}–${endTime}`,
      durationLabel,
      `${price}€ (caução ${deposit}€)`,
      eventLink,
    ];
    await fetch(
      `${SHEETS_GW}/spreadsheets/${SPREADSHEET_ID}/values/Clientes!A:K:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${lovableKey}`,
          "X-Connection-Api-Key": sheetsKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ values: [row] }),
      },
    );
  } catch {
    // non-fatal
  }

  return {
    ok: true,
    eventCreated: !!eventLink,
    eventLink,
    eventId,
    price,
    deposit,
    endTime,
    vanLabel: freeUnit,
  };
}

/** Marks the existing booking paid while preserving its calendar details and other payment labels. */
export async function markCalendarBookingPaid(options: {
  eventId: string;
  paymentId: string;
  kind: CalendarPaymentKind;
  invoiceNumber: number | null;
}): Promise<void> {
  const lovableKey = process.env.LOVABLE_API_KEY;
  const calKey = process.env.GOOGLE_CALENDAR_API_KEY;
  if (!lovableKey || !calKey) throw new Error("Calendar connection is not configured");
  const headers = {
    Authorization: `Bearer ${lovableKey}`,
    "X-Connection-Api-Key": calKey,
    "Content-Type": "application/json",
  };
  const url = `${CAL_GW}/calendars/${encodeURIComponent(CALENDAR_ID)}/events/${encodeURIComponent(options.eventId)}`;
  const existingResponse = await fetch(url, { headers });
  if (!existingResponse.ok) throw new Error(`Calendar event read failed: ${existingResponse.status}`);
  const existing = (await existingResponse.json()) as CalendarPaymentEvent;
  const update = calendarPaymentUpdate(existing, {
    id: options.paymentId,
    kind: options.kind,
    invoice_number: options.invoiceNumber,
  });
  const updated = await fetch(`${url}?sendUpdates=all`, {
    method: "PATCH",
    headers,
    body: JSON.stringify(update),
  });
  if (!updated.ok) throw new Error(`Calendar event update failed: ${updated.status}`);
}

// Availability check for a whole tier on a given day. Returns busy windows that
// apply to the tier (a slot is busy only when ALL units in the tier are booked
// at that time). Times are in minutes-from-midnight in Lisbon local time.
export type VanBusy = { startMin: number; endMin: number };

function minutesInTz(iso: string, dateISO: string): number {
  const d = new Date(iso);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ,
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  const localDate = `${get("year")}-${get("month")}-${get("day")}`;
  const mins = Number(get("hour")) * 60 + Number(get("minute"));
  if (localDate < dateISO) return 0;
  if (localDate > dateISO) return 24 * 60;
  return mins;
}

export async function getTierBusy(
  tier: VanTier,
  dateISO: string,
): Promise<{ ok: true; busy: VanBusy[]; totalUnits: number } | { ok: false; error: "missing_keys" | "invalid" }> {
  const lovableKey = process.env.LOVABLE_API_KEY;
  const calKey = process.env.GOOGLE_CALENDAR_API_KEY;
  if (!lovableKey || !calKey) return { ok: false, error: "missing_keys" };
  if (!VAN_TIERS.includes(tier) || !/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) {
    return { ok: false, error: "invalid" };
  }

  const offset = tzOffset(new Date(`${dateISO}T00:00:00Z`), TZ);
  const timeMin = `${dateISO}T00:00:00${offset}`;
  const timeMax = `${dateISO}T23:59:59${offset}`;

  const calHeaders = {
    Authorization: `Bearer ${lovableKey}`,
    "X-Connection-Api-Key": calKey,
    "Content-Type": "application/json",
  };

  const units = TIER_UNITS[tier];
  const perUnitWindows: VanBusy[][] = [];
  await Promise.all(
    units.map(async (unit, idx) => {
      perUnitWindows[idx] = [];
      try {
        const url =
          `${CAL_GW}/calendars/${encodeURIComponent(CALENDAR_ID)}/events` +
          `?singleEvents=true&orderBy=startTime` +
          `&timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(timeMax)}` +
          `&privateExtendedProperty=${encodeURIComponent(`van=${unit}`)}`;
        const res = await fetch(url, { headers: calHeaders });
        if (!res.ok) return;
        const data = (await res.json()) as {
          items?: {
            start?: { dateTime?: string; date?: string };
            end?: { dateTime?: string; date?: string };
          }[];
        };
        perUnitWindows[idx] = (data.items ?? [])
          .map((it) => {
            const startIso = it.start?.dateTime ?? (it.start?.date ? `${it.start.date}T00:00:00` : "");
            const endIso = it.end?.dateTime ?? (it.end?.date ? `${it.end.date}T00:00:00` : "");
            if (!startIso || !endIso) return null;
            return {
              startMin: it.start?.date ? 0 : minutesInTz(startIso, dateISO),
              endMin: it.end?.date ? 24 * 60 : minutesInTz(endIso, dateISO),
            };
          })
          .filter((b): b is VanBusy => b !== null && b.endMin > b.startMin);
      } catch {
        // ignore
      }
    }),
  );

  // Compute minute-level occupancy: busy for the tier iff every unit is busy.
  const totalUnits = units.length;
  const totalMin = 24 * 60;
  const counts = new Int8Array(totalMin);
  for (const windows of perUnitWindows) {
    for (const w of windows) {
      const s = Math.max(0, w.startMin);
      const e = Math.min(totalMin, w.endMin);
      for (let i = s; i < e; i++) counts[i]++;
    }
  }
  const busy: VanBusy[] = [];
  let cur: VanBusy | null = null;
  for (let i = 0; i < totalMin; i++) {
    if (counts[i] >= totalUnits) {
      if (!cur) cur = { startMin: i, endMin: i + 1 };
      else cur.endMin = i + 1;
    } else if (cur) {
      busy.push(cur);
      cur = null;
    }
  }
  if (cur) busy.push(cur);
  return { ok: true, busy, totalUnits };
}