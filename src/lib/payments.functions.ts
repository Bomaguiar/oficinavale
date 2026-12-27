import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getStripeErrorMessage, createStripeClient } from "@/lib/stripe.server";
import { openCheckout, quoteBookingPayment, settleSession } from "@/lib/payments.server";

type CheckoutResult = { clientSecret: string } | { error: string };

const envSchema = z.enum(["sandbox", "live"]);
const base = {
  environment: envSchema,
  origin: z.string().url().max(200),
  name: z.string().trim().min(2).max(80),
  phone: z.string().trim().min(6).max(20),
  email: z.string().trim().email().max(120).optional(),
  calendarEventId: z.string().trim().min(1).max(200).optional(),
};
const dateISO = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const hhmm = z.string().regex(/^\d{2}:\d{2}$/);

const vanSchema = z.object({
  ...base,
  kind: z.enum(["van_deposit", "van_rental"]),
  tier: z.enum(["premium", "economica", "compacta", "sete_lugares"]),
  dateISO,
  startTime: hhmm,
  hours: z.number().int().min(3).max(24),
  returnDateISO: dateISO.optional(),
  returnTime: hhmm.optional(),
  extraKm: z.enum(["none", "200", "300"]),
}).superRefine((input, ctx) => {
  const invalid = input.tier === "sete_lugares"
    ? input.hours !== 24 || !input.returnDateISO || !input.returnTime || input.returnDateISO < input.dateISO || (input.returnDateISO === input.dateISO && input.returnTime <= input.startTime)
    : input.hours > 12;
  if (invalid) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["returnDateISO"], message: "Devolução inválida" });
});
const serviceSchema = z.object({
  ...base,
  kind: z.literal("service"),
  services: z.array(z.string().min(1).max(80)).min(1).max(12),
  dateISO,
  time: hhmm,
  car: z.string().trim().min(2).max(80),
  plate: z.string().trim().min(2).max(15),
});

type VanInput = {
  kind: "van_deposit" | "van_rental"; tier: "premium" | "economica" | "compacta" | "sete_lugares"; dateISO: string; startTime: string; hours: number; returnDateISO?: string; returnTime?: string; extraKm: "none" | "200" | "300";
};
type ServiceInput = { kind: "service"; services: string[]; dateISO: string; time: string; car: string; plate: string };
type Common = { environment: "sandbox" | "live"; origin: string; name: string; phone: string; email?: string; calendarEventId?: string };
export type BookingPaymentRequest = Common & (VanInput | ServiceInput);
/** What the booking screens send; the pay button adds the environment and origin. */
export type BookingPaymentBody = Omit<Common, "environment" | "origin"> & (VanInput | ServiceInput);

/** Payment right after a booking. The amount is always worked out on the server. */
export const startBookingPayment = createServerFn({ method: "POST" })
  .inputValidator((d): BookingPaymentRequest => {
    const kind = (d as { kind?: unknown } | null)?.kind;
    const parsed = kind === "service" ? serviceSchema.parse(d) : vanSchema.parse(d);
    const { email, ...rest } = parsed;
    return { ...rest, ...(email ? { email } : {}) };
  })
  .handler(async ({ data }): Promise<CheckoutResult> => {
    const quote = await quoteBookingPayment(data);
    if ("error" in quote) return { error: quote.error };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // The global auth attacher supplies a token only when this visitor is signed in.
    // Verify it on the server; never trust a customer id sent by the browser.
    const authorization = getRequestHeader("authorization");
    let userId: string | undefined;
    let accountEmail: string | undefined;
    if (authorization?.startsWith("Bearer ")) {
      const { data: authenticated } = await supabaseAdmin.auth.getUser(authorization.slice(7));
      userId = authenticated.user?.id;
      accountEmail = authenticated.user?.email ?? undefined;
    }
    const customerEmail = data.email ?? accountEmail;
    const { data: row, error } = await supabaseAdmin
      .from("payments")
      .insert({
        user_id: userId ?? null,
        kind: data.kind,
        description: quote.description,
        amount_cents: quote.amountCents,
        customer_name: data.name,
        customer_phone: data.phone,
        customer_email: customerEmail ?? null,
        calendar_event_id: data.calendarEventId ?? null,
        booking_date: data.dateISO,
        environment: data.environment,
        ...(data.kind === "service" ? { car: data.car, plate: data.plate } : {}),
      })
      .select("id")
      .single();
    if (error || !row) return { error: "Não foi possível iniciar o pagamento." };
    try {
      const clientSecret = await openCheckout({
        paymentId: row.id, quote, env: data.environment, origin: new URL(data.origin).origin,
        ...(userId ? { userId } : {}),
        ...(customerEmail ? { email: customerEmail } : {}),
      });
      return { clientSecret };
    } catch (e) {
      return { error: getStripeErrorMessage(e) };
    }
  });

/** A signed-in customer pays an invoice the garage created for them. */
export const startInvoicePayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ paymentId: z.string().uuid(), environment: envSchema, origin: z.string().url().max(200) }).parse(d))
  .handler(async ({ data, context }): Promise<CheckoutResult> => {
    // Read as the caller: RLS only returns their own rows.
    const { data: row } = await context.supabase
      .from("payments")
      .select("id,user_id,kind,description,amount_cents,status")
      .eq("id", data.paymentId)
      .maybeSingle();
    if (!row || row.user_id !== context.userId || row.kind !== "invoice") return { error: "Fatura não encontrada." };
    if (row.status === "paid") return { error: "Esta fatura já está paga." };
    const email = typeof context.claims["email"] === "string" ? context.claims["email"] : undefined;
    try {
      const clientSecret = await openCheckout({
        paymentId: row.id,
        quote: { amountCents: row.amount_cents, title: "Fatura da oficina", description: row.description, taxCode: "txcd_20030000" },
        env: data.environment,
        origin: new URL(data.origin).origin,
        userId: context.userId,
        ...(email ? { email } : {}),
      });
      return { clientSecret };
    } catch (e) {
      return { error: getStripeErrorMessage(e) };
    }
  });

type ConfirmResult = { status: "paid" | "pending" | "unknown"; description?: string; amountCents?: number };

/** Return page: asks the provider whether this checkout was paid, and records it. */
export const confirmPayment = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ sessionId: z.string().regex(/^cs_[A-Za-z0-9_]+$/).max(200), environment: envSchema }).parse(d))
  .handler(async ({ data }): Promise<ConfirmResult> => {
    try {
      const stripe = createStripeClient(data.environment);
      const session = await stripe.checkout.sessions.retrieve(data.sessionId);
      const paid = session.status === "complete" && session.payment_status !== "unpaid";
      if (paid) await settleSession({ id: session.id, payment_status: session.payment_status, metadata: session.metadata }, data.environment);
      return {
        status: paid ? "paid" : "pending",
        ...(session.amount_total != null ? { amountCents: session.amount_total } : {}),
      };
    } catch (e) {
      console.error("confirmPayment failed", getStripeErrorMessage(e));
      return { status: "unknown" };
    }
  });

/** Admin marks how the invoice reached the customer. Only the delivery fields change; paid status is untouched. */
export const setInvoiceDelivery = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ paymentId: z.string().uuid(), deliveredVia: z.enum(["mao", "digital"]).nullable() }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: true } | { ok: false; error: string }> => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (isAdmin !== true) return { ok: false, error: "Sem acesso." };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("payments")
      .update({ delivered_via: data.deliveredVia, delivered_at: data.deliveredVia ? new Date().toISOString() : null })
      .eq("id", data.paymentId);
    return error ? { ok: false, error: "Não foi possível guardar." } : { ok: true };
  });
