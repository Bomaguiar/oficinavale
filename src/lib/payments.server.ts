import { createStripeClient, type StripeEnv, type WebhookSession } from "@/lib/stripe.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { isWeekendOrHoliday, loadVanRate, markCalendarBookingPaid, TIER_INFO, type VanTier } from "@/lib/booking.server";
import { paidNoticeEmail } from "@/lib/payment-notice";
import { serviceHistoryFromPayment, type PaymentKind } from "@/lib/post-payment";
import { calendarDayRentalCents, calendarDaysInclusive, fixedTotalCents, vanRentalCents, type ExtraKmOption } from "@/lib/payment-amounts";

// In-person services; prices on the site already include IVA.
const TAX_SERVICES = "txcd_20030000";
// A refundable deposit is not a sale.
const TAX_NONTAXABLE = "txcd_00000000";

export type { PaymentKind } from "@/lib/post-payment";

export type BookingPaymentInput =
  | {
      kind: "van_deposit" | "van_rental";
      tier: VanTier;
      dateISO: string;
      startTime: string;
      hours: number;
      returnDateISO?: string;
      returnTime?: string;
      extraKm: ExtraKmOption;
    }
  | { kind: "service"; services: string[]; dateISO: string; time: string; car: string; plate: string };

type Quote = { amountCents: number; description: string; title: string; taxCode: string };

/** Works out what to charge on the server, from the prices the admin set. */
export async function quoteBookingPayment(input: BookingPaymentInput): Promise<Quote | { error: string }> {
  if (input.kind === "service") {
    const { data, error } = await supabaseAdmin
      .from("service_packages")
      .select("name,price_label")
      .eq("active", true)
      .in("name", input.services);
    if (error) return { error: "Não foi possível ler os preços." };
    const labels: string[] = [];
    for (const name of input.services) {
      const row = data.find((r) => r.name === name);
      if (!row) return { error: "Serviço desconhecido." };
      labels.push(row.price_label);
    }
    const total = fixedTotalCents(labels);
    if (total == null) return { error: "Estes serviços não têm preço fixo; o valor é confirmado pela oficina." };
    return {
      amountCents: total,
      title: "Serviços de oficina",
      description: `Serviços: ${input.services.join(", ")} — ${input.dateISO} ${input.time} — ${input.car} ${input.plate}`,
      taxCode: TAX_SERVICES,
    };
  }

  const live = await loadVanRate(input.tier);
  const info = TIER_INFO[input.tier];
  const days = info.billing === "day" && input.returnDateISO
    ? calendarDaysInclusive(input.dateISO, input.returnDateISO)
    : null;
  if (info.billing === "day" && (days == null || days > 7 || !input.returnTime)) {
    return { error: "Indique datas e horas de levantamento e devolução válidas (até 7 dias)." };
  }
  const duration = info.billing === "day" && days !== null
    ? `${days} ${days === 1 ? "dia" : "dias"}`
    : `${input.hours}h`;
  const when = info.billing === "day"
    ? `${input.dateISO} ${input.startTime} → ${input.returnDateISO} ${input.returnTime}, ${duration}`
    : `${input.dateISO} ${input.startTime}, ${duration}`;
  if (input.kind === "van_deposit") {
    return {
      amountCents: Math.round(live.deposit * 100),
      title: "Caução de viatura",
      description: `Caução ${info.label} — ${when}`,
      taxCode: TAX_NONTAXABLE,
    };
  }
  return {
    amountCents: info.billing === "day"
      ? calendarDayRentalCents(live, input.dateISO, input.returnDateISO!, input.extraKm) ?? 0
      : vanRentalCents(live, input.hours, isWeekendOrHoliday(input.dateISO), input.extraKm),
    title: "Aluguer de viatura",
    description: `Aluguer ${info.label} — ${when}`,
    taxCode: TAX_SERVICES,
  };
}

// Finds the customer by userId metadata, then by email, else creates one.
async function resolveOrCreateCustomer(
  stripe: ReturnType<typeof createStripeClient>,
  options: { email?: string; userId?: string },
): Promise<string> {
  if (options.userId && !/^[a-zA-Z0-9_-]+$/.test(options.userId)) throw new Error("Invalid userId");
  if (options.userId) {
    const found = await stripe.customers.search({ query: `metadata['userId']:'${options.userId}'`, limit: 1 });
    const first = found.data[0];
    if (first) return first.id;
  }
  if (options.email) {
    const existing = await stripe.customers.list({ email: options.email, limit: 1 });
    const customer = existing.data[0];
    if (customer) {
      if (options.userId && customer.metadata?.["userId"] !== options.userId) {
        await stripe.customers.update(customer.id, { metadata: { ...customer.metadata, userId: options.userId } });
      }
      return customer.id;
    }
  }
  const created = await stripe.customers.create({
    ...(options.email && { email: options.email }),
    ...(options.userId && { metadata: { userId: options.userId } }),
  });
  return created.id;
}

export async function openCheckout(opts: {
  paymentId: string;
  quote: Quote;
  env: StripeEnv;
  origin: string;
  userId?: string;
  email?: string;
}): Promise<string> {
  const stripe = createStripeClient(opts.env);
  const customerId = opts.userId
    ? await resolveOrCreateCustomer(stripe, { userId: opts.userId, ...(opts.email && { email: opts.email }) })
    : undefined;

  const session = await stripe.checkout.sessions.create({
    line_items: [
      {
        price_data: {
          currency: "eur",
          product_data: { name: opts.quote.title, description: opts.quote.description.slice(0, 300), tax_code: opts.quote.taxCode },
          unit_amount: opts.quote.amountCents,
          tax_behavior: "inclusive",
        },
        quantity: 1,
      },
    ],
    mode: "payment",
    ui_mode: "embedded_page",
    return_url: `${opts.origin}/pagamento?session_id={CHECKOUT_SESSION_ID}`,
    automatic_tax: { enabled: true },
    // Card and MB WAY only, shown wherever the customer is.
    payment_method_types: ["card", "mb_way"],
    // Always charge in euros: MB WAY only works in EUR.
    adaptive_pricing: { enabled: false },
    payment_intent_data: { description: opts.quote.description.slice(0, 500) },
    metadata: { paymentId: opts.paymentId, ...(opts.userId && { userId: opts.userId }) },
    ...(customerId
      ? { customer: customerId, customer_update: { address: "auto" as const } }
      : opts.email
        ? { customer_email: opts.email }
        : {}),
  });

  await supabaseAdmin
    .from("payments")
    .update({ stripe_session_id: session.id, environment: opts.env })
    .eq("id", opts.paymentId)
    .neq("status", "paid");

  if (!session.client_secret) throw new Error("O pagamento não devolveu uma sessão válida.");
  return session.client_secret;
}

/** Marks the payment paid once the provider says the money is in. All follow-up actions are retry-safe. */
export async function settleSession(session: WebhookSession, env: StripeEnv): Promise<void> {
  const paymentId = session.metadata?.["paymentId"];
  if (!paymentId || session.payment_status === "unpaid") return;
  const columns = "id,user_id,kind,invoice_number,description,amount_cents,customer_name,customer_email,car,plate,calendar_event_id,booking_date,paid_at";
  // Only this call newly flips the row to paid, so the owner notice is sent once.
  const { data: flipped } = await supabaseAdmin
    .from("payments")
    .update({ status: "paid", paid_at: new Date().toISOString(), environment: env, stripe_session_id: session.id })
    .eq("id", paymentId)
    .neq("status", "paid")
    .select(columns)
    .maybeSingle();
  // A webhook retry still retries the history/calendar follow-ups if their first attempt failed.
  const row = flipped ?? (await supabaseAdmin
    .from("payments")
    .select(columns)
    .eq("id", paymentId)
    .eq("status", "paid")
    .maybeSingle()).data;
  if (!row) return;

  const followUps: Promise<void>[] = [];
  const history = serviceHistoryFromPayment({
    ...row,
    paid_at: row.paid_at ?? new Date().toISOString(),
  });
  if (history) {
    followUps.push((async () => {
      const { error } = await supabaseAdmin.from("service_records").insert(history);
      // The unique payment_id makes a retried confirmation a no-op.
      if (error && error.code !== "23505") throw error;
    })());
  }
  if (row.calendar_event_id && (row.kind === "service" || row.kind === "van_rental" || row.kind === "van_deposit")) {
    followUps.push(markCalendarBookingPaid({
      eventId: row.calendar_event_id,
      paymentId: row.id,
      kind: row.kind,
      invoiceNumber: row.invoice_number,
    }));
  }
  const results = await Promise.allSettled(followUps);
  for (const result of results) {
    if (result.status === "rejected") console.error("Post-payment follow-up failed", result.reason);
  }
  if (!flipped) return;

  let name = row.customer_name;
  let email = row.customer_email;
  if (row.user_id && (!name || !email)) {
    const { data: profile } = await supabaseAdmin.from("profiles").select("full_name,email").eq("id", row.user_id).maybeSingle();
    name = name ?? profile?.full_name ?? null;
    email = email ?? profile?.email ?? null;
  }
  const notice = paidNoticeEmail({
    invoiceNumber: row.invoice_number, customerName: name, plate: row.plate, amountCents: row.amount_cents, description: row.description,
  });
  const { notifyOwner } = await import("@lovable.dev/email-js");
  const result = await notifyOwner(
    { ...notice, ...(email ? { replyTo: email } : {}) },
    { apiKey: process.env["LOVABLE_API_KEY"], idempotencyKey: `payment-paid-${row.id}` },
  );
  console.log("owner notification", JSON.stringify(result));
}

export async function failSession(session: WebhookSession): Promise<void> {
  const paymentId = session.metadata?.["paymentId"];
  if (!paymentId) return;
  await supabaseAdmin.from("payments").update({ status: "failed" }).eq("id", paymentId).eq("status", "pending");
}
