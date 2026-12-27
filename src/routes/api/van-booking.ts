import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { createVanBooking } from "@/lib/booking.server";

const schema = z.object({
  tier: z.enum(["premium", "economica", "compacta", "sete_lugares"]),
  name: z.string().min(2).max(80),
  phone: z.string().min(6).max(20),
  email: z.string().email().max(120).optional().or(z.literal("")),
  dateISO: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  hours: z.number().int().min(3).max(24),
  returnDateISO: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  returnTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  extraKm: z.enum(["none", "200", "300"]),
  dateLabel: z.string().min(2).max(120),
}).superRefine((input, ctx) => {
  const invalid = input.tier === "sete_lugares"
    ? input.hours !== 24 || !input.returnDateISO || !input.returnTime || input.returnDateISO < input.dateISO || (input.returnDateISO === input.dateISO && input.returnTime <= input.startTime)
    : input.hours > 12;
  if (invalid) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["returnDateISO"], message: "Devolução inválida" });
});

export const Route = createFileRoute("/api/van-booking")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const json = (await request.json().catch(() => null)) as unknown;
        const parsed = schema.safeParse(json);
        if (!parsed.success) {
          return Response.json({ ok: false, error: "invalid_input" }, { status: 400 });
        }
        const { email, ...rest } = parsed.data;
        const result = await createVanBooking({ ...rest, email: email || undefined });
        if (!result.ok) {
          const status = result.error === "missing_keys" ? 500 : 200;
          return Response.json({ ok: false, error: result.error }, { status });
        }
        return Response.json({
          ok: true,
          eventCreated: result.eventCreated,
          eventId: result.eventId,
          price: result.price,
          deposit: result.deposit,
          endTime: result.endTime,
          vanLabel: result.vanLabel,
        });
      },
    },
  },
});
