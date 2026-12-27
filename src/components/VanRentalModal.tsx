import { BookingPayButton } from "@/components/PaymentDialog";
import { supabase } from "@/integrations/supabase/client";
import { useEffect, useMemo, useState } from "react";
import { z } from "zod";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { vanRentalWhatsappLink } from "@/lib/whatsapp";
import compactVanAsset from "@/assets/compact-van.jpeg.asset.json";
import premiumVanAsset from "@/assets/premium-van.png.asset.json";
import sevenSeatFrontLeftAsset from "@/assets/seven-seat-front-left.jpeg.asset.json";
import sevenSeatFrontRightAsset from "@/assets/seven-seat-front-right.jpeg.asset.json";
import sevenSeatSideAsset from "@/assets/seven-seat-side.jpeg.asset.json";
import { Check, ChevronLeft, MessageCircle, Truck, Car, Users, FileCheck, Snowflake, Ruler } from "lucide-react";

type Tier = "premium" | "economica" | "compacta" | "sete_lugares";
type Billing = "hour" | "day";

const TIERS: {
  id: Tier;
  label: string;
  short: string;
  rateWeekday: number;
  rateWeekend: number;
  weekendSame: boolean;
  deposit: number;
  billing: Billing;
  ac: boolean | null;
  dims: string | null;
  model: string;
  units: number;
  seats?: number;
}[] = [
  {
    id: "premium",
    label: "Premium",
    short: "Carrinha Nova",
    rateWeekday: 15,
    rateWeekend: 15,
    weekendSame: true,
    deposit: 300,
    billing: "hour",
    ac: true,
    dims: "3,70 × 1,75 × 1,90 m",
    model: "Renault Master — caixa de carga",
    units: 1,
  },
  {
    id: "economica",
    label: "Económica",
    short: "Low cost",
    rateWeekday: 10,
    rateWeekend: 12.5,
    weekendSame: false,
    deposit: 200,
    billing: "hour",
    ac: false,
    dims: "3,10 × 1,75 × 1,90 m",
    model: "Renault Master — caixa de carga",
    units: 2,
  },
  {
    id: "compacta",
    label: "Compacta",
    short: "Caixa pequena",
    rateWeekday: 10,
    rateWeekend: 10,
    weekendSame: true,
    deposit: 200,
    billing: "hour",
    ac: null,
    dims: "1,85 × 1,30 × 1,20 m",
    model: "Carrinha compacta — caixa de carga",
    units: 1,
  },
  {
    id: "sete_lugares",
    label: "7 lugares",
    short: "Automóvel",
    rateWeekday: 75,
    rateWeekend: 75,
    weekendSame: true,
    deposit: 300,
    billing: "day",
    ac: null,
    dims: null,
    model: "Automóvel de 7 lugares",
    units: 1,
    seats: 7,
  },
];

const MIN_HOURS = 3;
const START_SLOTS = [
  "09:00","10:00","11:00","12:00","13:00","14:00","15:00","16:00",
];
const HOUR_OPTIONS = [3, 4, 5, 6, 8, 10, 12];
const RETURN_SLOTS = [...START_SLOTS, "17:00", "18:00"];

const PT_HOLIDAYS_MMDD = new Set([
  "01-01","04-25","05-01","06-10","08-15","10-05","11-01","12-01","12-08","12-25",
]);
function isWeekendOrHoliday(d: Date) {
  const dow = d.getDay();
  if (dow === 0 || dow === 6) return true;
  const mmdd = `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return PT_HOLIDAYS_MMDD.has(mmdd);
}

function nextDays(count = 14) {
  const out: Date[] = [];
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  while (out.length < count) {
    d.setDate(d.getDate() + 1);
    out.push(new Date(d));
  }
  return out;
}

const formatDate = (d: Date) =>
  d.toLocaleDateString("pt-PT", { weekday: "short", day: "2-digit", month: "short" });
const formatDateLong = (d: Date) =>
  d.toLocaleDateString("pt-PT", { weekday: "long", day: "2-digit", month: "long", year: "numeric" });
const dateKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const schema = z.object({
  name: z.string().trim().min(2, "Indique o seu nome").max(80),
  phone: z
    .string()
    .trim()
    .min(9, "Telefone inválido")
    .max(20)
    .regex(/^[+0-9\s]+$/, "Telefone inválido"),
  email: z.union([z.literal(""), z.string().trim().email("Email inválido").max(120)]),
  consent: z.literal(true, { errorMap: () => ({ message: "Tem de aceitar a política" }) }),
});

export function VanRentalModal({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const [step, setStep] = useState(1);
  const [TIERS_LIVE, setTiersLive] = useState(TIERS);
  useEffect(() => {
    supabase
      .from("van_rates")
      .select("tier, rate_weekday, rate_weekend, deposit")
      .then(({ data }) => {
        if (!data) return;
        setTiersLive(
          TIERS.map((t) => {
            const r = data.find((x) => x.tier === t.id);
            return r
              ? { ...t, rateWeekday: Number(r.rate_weekday), rateWeekend: Number(r.rate_weekend), deposit: Number(r.deposit), weekendSame: Number(r.rate_weekday) === Number(r.rate_weekend) }
              : t;
          }),
        );
      });
  }, []);
  const [tier, setTier] = useState<Tier>("premium");
  const [date, setDate] = useState<Date | null>(null);
  const [startTime, setStartTime] = useState<string | null>(null);
  const [hours, setHours] = useState<number>(MIN_HOURS);
  const [returnDate, setReturnDate] = useState<Date | null>(null);
  const [returnTime, setReturnTime] = useState<string | null>(null);
  const [extraKm, setExtraKm] = useState<"none" | "200" | "300">("none");
  const [form, setForm] = useState({ name: "", phone: "", email: "", consent: false });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState<
    | null
    | { type: "calendar"; price: number; deposit: number; vanLabel: string; docsLink: string; eventId: string }
    | { type: "whatsapp"; link: string }
  >(null);
  const [submitting, setSubmitting] = useState(false);
  const [slotTaken, setSlotTaken] = useState(false);
  const [busy, setBusy] = useState<{ startMin: number; endMin: number }[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);

  const dates = useMemo(() => nextDays(14), []);
  const returnDates = useMemo(() => {
    if (!date) return [];
    return Array.from({ length: 7 }, (_, index) => {
      const d = new Date(date);
      d.setDate(d.getDate() + index);
      return d;
    });
  }, [date]);
  const tierInfo = TIERS_LIVE.find((t) => t.id === tier)!;

  const isWeekend = date ? isWeekendOrHoliday(date) : false;
  const isDaily = tierInfo.billing === "day";
  const dailyDays = isDaily && date && returnDate
    ? Math.round((Date.UTC(returnDate.getFullYear(), returnDate.getMonth(), returnDate.getDate()) - Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())) / 86_400_000) + 1
    : null;
  const dailyEndValid = !isDaily || Boolean(
    date && startTime && returnDate && returnTime && dailyDays && dailyDays >= 1 && dailyDays <= 7 &&
    (dateKey(returnDate) > dateKey(date) || returnTime > startTime),
  );
  const rate = isDaily ? tierInfo.rateWeekday : isWeekend ? tierInfo.rateWeekend : tierInfo.rateWeekday;
  const kmFee = extraKm === "300" ? 30 : extraKm === "200" ? 10 : 0;
  const price = Math.round(((isDaily ? (dailyDays ?? 0) : hours) * rate + kmFee) * 100) / 100;

  useEffect(() => {
    if (open) {
      setStep(1);
      setTier("premium");
      setDate(null);
      setStartTime(null);
      setHours(MIN_HOURS);
      setReturnDate(null);
      setReturnTime(null);
      setExtraKm("none");
      setForm({ name: "", phone: "", email: "", consent: false });
      setDone(null);
      setErrors({});
      setSubmitting(false);
      setSlotTaken(false);
      setBusy([]);
      setLoadingSlots(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open || !date) {
      setBusy([]);
      return;
    }
    const dateISO = dateKey(date);
    let cancelled = false;
    setLoadingSlots(true);
    fetch("/api/van-availability", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tier, dateISO }),
    })
      .then((r) => r.json())
      .then((d: { ok?: boolean; busy?: { startMin: number; endMin: number }[] }) => {
        if (cancelled) return;
        setBusy(d?.ok && Array.isArray(d.busy) ? d.busy : []);
      })
      .catch(() => {
        if (!cancelled) setBusy([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingSlots(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, date, tier]);

  const toMin = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    return h * 60 + m;
  };
  const isSlotTaken = (slot: string) => {
    const m = toMin(slot);
    return busy.some((b) => m >= b.startMin && m < b.endMin);
  };

  useEffect(() => {
    if (startTime && isSlotTaken(startTime)) setStartTime(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy]);

  async function submit() {
    const parsed = schema.safeParse(form);
    if (!parsed.success) {
      const e: Record<string, string> = {};
      parsed.error.issues.forEach((i) => (e[String(i.path[0])] = i.message));
      setErrors(e);
      return;
    }
    if (!date || !startTime || !dailyEndValid) return;
    setSubmitting(true);
    setSlotTaken(false);

    const dateISO = dateKey(date);

    try {
      const res = await fetch("/api/van-booking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tier,
          name: form.name,
          phone: form.phone,
          email: form.email,
          dateISO,
          startTime,
          hours,
          ...(isDaily && returnDate && returnTime ? { returnDateISO: dateKey(returnDate), returnTime } : {}),
          extraKm,
          dateLabel: formatDateLong(date),
        }),
      });
      const data = (await res.json().catch(() => null)) as
        | { ok?: boolean; error?: string; price?: number; deposit?: number; vanLabel?: string; eventId?: string }
        | null;
      if (data && data.ok === false && data.error === "slot_taken") {
        setSlotTaken(true);
        setSubmitting(false);
        setStep(2);
        return;
      }
      if (data && data.ok === true) {
        const vanLabel = data.vanLabel ?? tierInfo.label;
        const docsLink = vanRentalWhatsappLink({
          tierLabel: tierInfo.label,
          vanLabel,
          date: formatDateLong(date),
          startTime,
          hours,
          billing: tierInfo.billing,
          ...(isDaily && dailyDays && returnDate && returnTime ? { days: dailyDays, returnDate: formatDateLong(returnDate), returnTime } : {}),
          extraKm,
          price: data.price ?? price,
          deposit: data.deposit ?? tierInfo.deposit,
          name: form.name,
          phone: form.phone,
        });
        setSubmitting(false);
        setDone({
          type: "calendar",
          price: data.price ?? price,
          deposit: data.deposit ?? tierInfo.deposit,
          vanLabel,
          docsLink,
          eventId: data.eventId ?? "",
        });
        if (typeof window !== "undefined") {
          window.open(docsLink, "_blank", "noopener,noreferrer");
        }
        return;
      }
    } catch {
      // fall through to whatsapp fallback
    }

    const link = vanRentalWhatsappLink({
      tierLabel: tierInfo.label,
      vanLabel: tierInfo.label,
      date: formatDateLong(date),
      startTime,
      hours,
      billing: tierInfo.billing,
      ...(isDaily && dailyDays && returnDate && returnTime ? { days: dailyDays, returnDate: formatDateLong(returnDate), returnTime } : {}),
      extraKm,
      price,
      deposit: tierInfo.deposit,
      name: form.name,
      phone: form.phone,
    });
    setSubmitting(false);
    setDone({ type: "whatsapp", link });
    if (typeof window !== "undefined") {
      window.open(link, "_blank", "noopener,noreferrer");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-1.5rem)] max-w-lg max-h-[calc(100dvh-1.5rem)] bg-surface border-border p-0 overflow-hidden">
        <div className="bg-brand h-1 w-full" />
        <div className="max-h-[calc(100dvh-2rem)] overflow-y-auto overflow-x-hidden p-6 sm:p-8">
          <DialogHeader>
            <DialogTitle className="text-2xl font-display">
              {done ? "Reserva registada" : "Alugar viatura"}
            </DialogTitle>
            {!done && (
              <div className="mt-2 flex items-center gap-1.5">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className={`h-1 flex-1 rounded-full ${n <= step ? "bg-brand" : "bg-white/10"}`}
                  />
                ))}
              </div>
            )}
          </DialogHeader>

          {done ? (
            <div className="mt-6 space-y-4 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-brand/15">
                <Check className="h-7 w-7 text-brand" />
              </div>
              <p className="text-base text-foreground">
                {done.type === "calendar"
                  ? `A viatura foi reservada (${done.vanLabel}).`
                  : "Abrimos o WhatsApp com a sua reserva preenchida."}
                <br />
                <span className="text-muted-foreground text-sm">
                  Valor estimado:{" "}
                  <strong className="text-foreground">
                    {done.type === "calendar" ? done.price : price}€
                  </strong>
                  {done.type === "calendar" && (
                    <> · Caução <strong className="text-foreground">{done.deposit}€</strong></>
                  )}
                </span>
              </p>
              <div className="rounded-lg border border-brand/30 bg-brand/5 px-4 py-3 text-left text-sm">
                <p className="text-foreground font-medium">A reserva vai ser confirmada pela oficina.</p>
              </div>
              <div className="rounded-lg border border-border bg-background p-4 text-left text-sm">
                <p className="flex items-center gap-2 font-medium text-foreground">
                  <FileCheck className="h-4 w-4 text-brand" /> Falta enviar os documentos
                </p>
                <p className="mt-2 text-muted-foreground">
                  Envie por WhatsApp ou email (reservas@oficinavale.com):
                </p>
                <ul className="mt-2 list-disc pl-5 text-muted-foreground space-y-1">
                  <li>Cartão de Cidadão ou Passaporte</li>
                  <li>Carta de Condução</li>
                  <li>Comprovativo de Morada</li>
                </ul>
              </div>
              {done.type === "calendar" && date && startTime && (
                <div className="space-y-2">
                  <p className="text-sm text-muted-foreground">Pode pagar já com cartão ou MB WAY (opcional):</p>
                  {(["van_deposit", "van_rental"] as const).map((kind) => (
                    <BookingPayButton
                      key={kind}
                      label={kind === "van_deposit" ? `Pagar caução (${done.deposit}€)` : `Pagar aluguer (${done.price}€)`}
                      request={{
                        kind,
                        ...(done.eventId ? { calendarEventId: done.eventId } : {}),
                        tier,
                        dateISO: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`,
                        startTime,
                        hours,
                        ...(isDaily && returnDate && returnTime ? { returnDateISO: dateKey(returnDate), returnTime } : {}),
                        extraKm,
                        name: form.name,
                        phone: form.phone,
                        ...(form.email.trim() ? { email: form.email.trim() } : {}),
                      }}
                    />
                  ))}
                </div>
              )}
              <a
                href={done.type === "calendar" ? done.docsLink : done.link}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-brand px-5 py-3 text-sm font-semibold text-brand-foreground hover:opacity-90"
              >
                <MessageCircle className="h-4 w-4" /> Enviar documentos por WhatsApp
              </a>
              <button
                onClick={() => onOpenChange(false)}
                className="block w-full text-sm text-muted-foreground hover:text-foreground"
              >
                Fechar
              </button>
            </div>
          ) : (
            <div className="mt-6">
              {step === 1 && (
                <div className="space-y-3">
                  <p className="text-sm text-muted-foreground">Escolha a viatura</p>
                  <div className="grid grid-cols-1 gap-2">
                    {TIERS_LIVE.map((t) => {
                      const selected = tier === t.id;
                      return (
                        <button
                          key={t.id}
                          onClick={() => {
                            setTier(t.id);
                            setHours(t.billing === "day" ? 24 : MIN_HOURS);
                            setReturnDate(t.billing === "day" ? date : null);
                            setReturnTime(t.billing === "day" ? "18:00" : null);
                            setStartTime(null);
                          }}
                          className={`rounded-lg border p-4 text-left transition ${
                            selected
                              ? "border-brand bg-brand/10"
                              : "border-border bg-background hover:border-white/30"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2">
                              {t.billing === "day" ? (
                                <Car className="h-5 w-5 text-brand shrink-0" />
                              ) : (
                                <Truck className="h-5 w-5 text-brand shrink-0" />
                              )}
                              <div>
                                <div className="text-sm font-semibold text-foreground">
                                  {t.label}{" "}
                                  <span className="text-xs font-normal text-muted-foreground">
                                    · {t.short}
                                  </span>
                                </div>
                                <div className="text-xs text-muted-foreground mt-0.5">
                                  {t.model}
                                </div>
                              </div>
                            </div>
                            {selected && (
                              <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand">
                                <Check className="h-3 w-3 text-brand-foreground stroke-[3]" />
                              </div>
                            )}
                          </div>
                          <div className="mt-3 grid grid-cols-2 gap-2 text-[11px] text-muted-foreground">
                            {t.dims && (
                              <div className="flex items-center gap-1.5">
                                <Ruler className="h-3.5 w-3.5" /> {t.dims}
                              </div>
                            )}
                            {t.seats && (
                              <div className="flex items-center gap-1.5">
                                <Users className="h-3.5 w-3.5" /> {t.seats} lugares
                              </div>
                            )}
                            {t.ac !== null && (
                              <div className="flex items-center gap-1.5">
                                <Snowflake className={`h-3.5 w-3.5 ${t.ac ? "text-brand" : "opacity-40"}`} />
                                {t.ac ? "Ar condicionado" : "Sem AC"}
                              </div>
                            )}
                          </div>
                          {t.id === "premium" && (
                            <img
                              src={premiumVanAsset.url}
                              alt="Carrinha nova branca Renault Master da Oficina Vale"
                              width={528}
                              height={600}
                              loading="lazy"
                              className="mt-3 h-40 w-full rounded-md border border-border object-cover object-center"
                            />
                          )}
                          {t.id === "compacta" && (
                            <img
                              src={compactVanAsset.url}
                              alt="Carrinha compacta branca da Oficina Vale"
                              width={1600}
                              height={1200}
                              loading="lazy"
                              className="mt-3 h-28 w-full rounded-md border border-border object-cover"
                            />
                          )}
                          {t.id === "sete_lugares" && (
                            <div className="mt-3 grid grid-cols-2 gap-2">
                              <img
                                src={sevenSeatFrontLeftAsset.url}
                                alt="Automóvel azul de 7 lugares da Oficina Vale"
                                width={1920}
                                height={1440}
                                loading="lazy"
                                className="col-span-2 h-32 w-full rounded-md border border-border object-cover"
                              />
                              <img
                                src={sevenSeatFrontRightAsset.url}
                                alt="Vista dianteira lateral do automóvel de 7 lugares"
                                width={1920}
                                height={1440}
                                loading="lazy"
                                className="h-20 w-full rounded-md border border-border object-cover"
                              />
                              <img
                                src={sevenSeatSideAsset.url}
                                alt="Vista lateral do automóvel de 7 lugares"
                                width={1920}
                                height={1440}
                                loading="lazy"
                                className="h-20 w-full rounded-md border border-border object-cover"
                              />
                            </div>
                          )}
                          <div className="mt-2 text-xs text-foreground">
                            <span className="font-semibold text-brand">
                              {t.rateWeekday}€/{t.billing === "day" ? "dia" : "h"}
                            </span>
                            {" "}{t.billing === "day" ? "por dia de calendário" : "dias úteis"}
                            {t.weekendSame ? (
                              <span className="text-muted-foreground"> · mesmo preço aos fins de semana e feriados</span>
                            ) : (
                              <span className="text-muted-foreground">
                                {" "}· <span className="text-foreground">{t.rateWeekend}€/h</span> fins de semana e feriados
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-muted-foreground mt-1">
                            Caução {t.deposit}€ · mínimo {t.billing === "day" ? "1 dia" : `${MIN_HOURS}h`}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <div className="rounded-lg border border-border bg-background p-3 text-[11px] text-muted-foreground">
                    Km adicionais: acima de 200 km +10€ · acima de 300 km +30€ (taxa única).
                  </div>
                  <button
                    className="w-full mt-2 inline-flex items-center justify-center rounded-md px-4 h-10 text-sm font-semibold bg-brand text-brand-foreground hover:opacity-90"
                    onClick={() => setStep(2)}
                  >
                    Ver disponibilidade
                  </button>
                </div>
              )}

              {step === 2 && (
                <div className="space-y-4">
                  {slotTaken && (
                    <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-foreground">
                      Sem disponibilidade nesse horário. Escolha outra hora ou dia.
                    </div>
                  )}
                  <div>
                    <p className="text-sm text-muted-foreground mb-2">Dia de levantamento</p>
                    <div className="flex max-w-full min-w-0 gap-2 overflow-x-auto pb-2">
                      {dates.map((d) => {
                        const sel = date && d.toDateString() === date.toDateString();
                        const we = isWeekendOrHoliday(d);
                        return (
                          <button
                            key={d.toISOString()}
                            onClick={() => {
                              setDate(d);
                              if (isDaily) {
                                setReturnDate(d);
                                setReturnTime("18:00");
                              }
                            }}
                            className={`flex-shrink-0 rounded-lg border px-3 py-2 text-xs uppercase tracking-wide ${
                              sel
                                ? "border-brand bg-brand/10 text-foreground"
                                : "border-border hover:border-white/30 text-muted-foreground"
                            }`}
                          >
                            {formatDate(d)}
                            {we && <span className="ml-1 text-brand">•</span>}
                          </button>
                        );
                      })}
                    </div>
                    {date && isWeekend && !tierInfo.weekendSame && (
                      <p className="text-[11px] text-brand mt-1">
                        Fim de semana / feriado — tarifa {tierInfo.rateWeekend}€/{isDaily ? "dia" : "h"}.
                      </p>
                    )}
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground mb-2">Hora de levantamento</p>
                    {!date ? (
                      <p className="text-xs text-muted-foreground">Escolha primeiro o dia.</p>
                    ) : loadingSlots ? (
                      <p className="text-xs text-muted-foreground">A verificar disponibilidade…</p>
                    ) : (
                      (() => {
                        const free = START_SLOTS.filter((s) => !isSlotTaken(s));
                        if (free.length === 0) {
                          return (
                            <p className="text-xs text-muted-foreground">
                              Sem horas livres para {tierInfo.label} neste dia.
                            </p>
                          );
                        }
                        return (
                          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                            {free.map((s) => (
                              <button
                                key={s}
                                onClick={() => setStartTime(s)}
                                className={`rounded-md border px-2 py-2 text-sm font-medium ${
                                  startTime === s
                                    ? "border-brand bg-brand/10 text-foreground"
                                    : "border-border hover:border-white/30 text-muted-foreground"
                                }`}
                              >
                                {s}
                              </button>
                            ))}
                          </div>
                        );
                      })()
                    )}
                  </div>
                  {isDaily ? (
                    <div className="space-y-4">
                      <div>
                        <p className="text-sm text-muted-foreground mb-2">Dia de devolução</p>
                        <div className="flex max-w-full min-w-0 gap-2 overflow-x-auto pb-2">
                          {returnDates.map((d) => {
                            const sel = returnDate && d.toDateString() === returnDate.toDateString();
                            return (
                              <button
                                key={d.toISOString()}
                                onClick={() => {
                                  setReturnDate(d);
                                  setReturnTime(null);
                                }}
                                className={`flex-shrink-0 rounded-lg border px-3 py-2 text-xs uppercase tracking-wide ${
                                  sel
                                    ? "border-brand bg-brand/10 text-foreground"
                                    : "border-border hover:border-white/30 text-muted-foreground"
                                }`}
                              >
                                {formatDate(d)}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground mb-2">Hora de devolução</p>
                        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                          {RETURN_SLOTS.filter((s) =>
                            !date || !returnDate || dateKey(returnDate) > dateKey(date) || !startTime || toMin(s) > toMin(startTime),
                          ).map((s) => (
                            <button
                              key={s}
                              onClick={() => setReturnTime(s)}
                              className={`rounded-md border px-2 py-2 text-sm font-medium ${
                                returnTime === s
                                  ? "border-brand bg-brand/10 text-foreground"
                                  : "border-border hover:border-white/30 text-muted-foreground"
                              }`}
                            >
                              {s}
                            </button>
                          ))}
                        </div>
                      </div>
                      {dailyDays && (
                        <p className="text-xs text-muted-foreground">
                          Duração: {dailyDays} {dailyDays === 1 ? "dia" : "dias"} de calendário.
                        </p>
                      )}
                    </div>
                  ) : (
                    <div>
                      <p className="text-sm text-muted-foreground mb-2">Duração (mínimo {MIN_HOURS}h)</p>
                      <div className="grid grid-cols-4 gap-2">
                        {HOUR_OPTIONS.map((h) => (
                          <button
                            key={h}
                            onClick={() => setHours(h)}
                            className={`rounded-md border px-2 py-2 text-sm font-medium ${
                              hours === h
                                ? "border-brand bg-brand/10 text-foreground"
                                : "border-border hover:border-white/30 text-muted-foreground"
                            }`}
                          >
                            {h}h
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  <div>
                    <p className="text-sm text-muted-foreground mb-2">Km previstos</p>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { id: "none", label: "Até 200 km", extra: "" },
                          { id: "200", label: ">200 km", extra: "+10€" },
                          { id: "300", label: ">300 km", extra: "+30€" },
                        ] as const
                      ).map((o) => (
                        <button
                          key={o.id}
                          onClick={() => setExtraKm(o.id)}
                          className={`rounded-md border px-2 py-2 text-xs font-medium ${
                            extraKm === o.id
                              ? "border-brand bg-brand/10 text-foreground"
                              : "border-border hover:border-white/30 text-muted-foreground"
                          }`}
                        >
                          {o.label}
                          {o.extra && <span className="block text-[10px] opacity-70">{o.extra}</span>}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border bg-background px-4 py-3 text-sm flex items-center justify-between">
                    <div>
                      <div className="text-muted-foreground">Valor estimado</div>
                      <div className="text-[11px] text-muted-foreground">
                        Caução {tierInfo.deposit}€ (não incluído)
                      </div>
                    </div>
                    <span className="text-lg font-display font-bold text-foreground">{price}€</span>
                  </div>
                  <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-2">
                    <button
                      onClick={() => setStep(1)}
                      className="inline-flex h-10 items-center justify-center gap-1 rounded-md border border-border bg-background px-3 text-sm font-medium text-foreground hover:border-white/30"
                    >
                      <ChevronLeft className="h-4 w-4" /> Voltar
                    </button>
                    <button
                      disabled={!date || !startTime || !dailyEndValid}
                      onClick={() => setStep(3)}
                      className="inline-flex h-10 min-w-0 w-full items-center justify-center rounded-md bg-brand px-4 text-sm font-semibold text-brand-foreground hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Continuar
                    </button>
                  </div>
                </div>
              )}

              {step === 3 && (
                <div className="space-y-3">
                  <Field
                    label="Nome"
                    value={form.name}
                    onChange={(v) => setForm({ ...form, name: v })}
                    error={errors.name}
                    placeholder="O seu nome"
                  />
                  <Field
                    label="Telefone"
                    value={form.phone}
                    onChange={(v) => setForm({ ...form, phone: v })}
                    error={errors.phone}
                    placeholder="9XX XXX XXX"
                    type="tel"
                  />
                  <Field
                    label="Email (opcional)"
                    value={form.email}
                    onChange={(v) => setForm({ ...form, email: v })}
                    error={errors.email}
                    placeholder="email@exemplo.pt"
                    type="email"
                  />
                  <div className="rounded-lg border border-border bg-background p-3 text-xs text-muted-foreground">
                    <p className="font-medium text-foreground">Documentos necessários</p>
                    <p className="mt-1">
                      Após reservar, envie por WhatsApp ou email (reservas@oficinavale.com): Cartão de
                      Cidadão ou Passaporte, Carta de Condução e Comprovativo de Morada.
                    </p>
                  </div>
                  <div className="rounded-lg border border-brand/30 bg-brand/5 p-3 text-xs text-foreground">
                    A reserva vai ser confirmada pela oficina após validação da disponibilidade e dos documentos.
                  </div>
                  <label className="flex items-start gap-2 text-xs text-muted-foreground pt-1">
                    <input
                      type="checkbox"
                      checked={form.consent}
                      onChange={(e) => setForm({ ...form, consent: e.target.checked })}
                      className="mt-0.5 accent-[color:var(--brand)]"
                    />
                    <span>
                      Aceito a{" "}
                      <a href="/privacidade" className="text-foreground underline">
                        política de privacidade
                      </a>
                      .
                    </span>
                  </label>
                  {errors.consent && <p className="text-xs text-destructive">{errors.consent}</p>}
                  <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-2 pt-2">
                    <button
                      onClick={() => setStep(2)}
                      className="inline-flex h-10 items-center justify-center gap-1 rounded-md border border-border bg-background px-3 text-sm font-medium text-foreground hover:border-white/30"
                    >
                      <ChevronLeft className="h-4 w-4" /> Voltar
                    </button>
                    <button
                      onClick={submit}
                      disabled={submitting}
                      className="inline-flex h-10 min-w-0 w-full items-center justify-center rounded-md bg-brand px-4 text-sm font-semibold text-brand-foreground hover:opacity-90 disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      {submitting ? "A reservar…" : "Confirmar reserva"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Field({
  label,
  value,
  onChange,
  error,
  placeholder,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  placeholder?: string;
  type?: string;
}) {
  return (
    <div>
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <Input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="mt-1 bg-background border-border"
      />
      {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
    </div>
  );
}
