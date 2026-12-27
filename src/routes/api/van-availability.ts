import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { getTierBusy } from "@/lib/booking.server";

const schema = z.object({
  tier: z.enum(["premium", "economica", "compacta", "sete_lugares"]),
  dateISO: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const Route = createFileRoute("/api/van-availability")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const json = (await request.json().catch(() => null)) as unknown;
        const parsed = schema.safeParse(json);
        if (!parsed.success) {
          return Response.json({ ok: false, error: "invalid_input" }, { status: 400 });
        }
        const result = await getTierBusy(parsed.data.tier, parsed.data.dateISO);
        if (!result.ok) {
          const status = result.error === "missing_keys" ? 500 : 400;
          return Response.json({ ok: false, error: result.error }, { status });
        }
        return Response.json({ ok: true, busy: result.busy, totalUnits: result.totalUnits });
      },
    },
  },
});
