import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { formatCents } from "@/lib/payment-amounts";

const reportSchema = z.object({
  completed: z.number(), previous_completed: z.number(), new_clients: z.number(), previous_clients: z.number(), total_clients: z.number(),
  pending: z.number(), overdue: z.number(), paid_cents: z.number(), unpaid_invoices: z.number(), unpaid_cents: z.number(), undelivered: z.number(),
  top_services: z.array(z.object({ service: z.string(), count: z.number() })),
  months: z.array(z.object({ month: z.string(), completed: z.number(), clients: z.number() })),
  pending_work: z.array(z.object({ id: z.string(), customer_id: z.string(), service: z.string(), car: z.string(), plate: z.string().nullable(), service_date: z.string(), customer: z.string() })),
});

export function GarageDashboard() {
  const report = useQuery({
    queryKey: ["garage-dashboard"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("garage_dashboard");
      if (error) throw new Error("Não foi possível carregar os indicadores.");
      return reportSchema.parse(data);
    },
  });
  if (report.isPending) return <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="A carregar indicadores">{[1,2,3,4].map((n) => <div key={n} className="h-32 animate-pulse rounded-lg bg-surface" />)}</div>;
  if (report.isError) return <div role="alert"><p>{report.error.message}</p><button className="mt-3 text-brand" onClick={() => report.refetch()}>Tentar novamente</button></div>;
  const r = report.data;
  const max = Math.max(1, ...r.months.map((m) => m.completed));
  const delta = (current: number, previous: number) => `${current - previous >= 0 ? "+" : ""}${current - previous} face aos 30 dias anteriores`;
  return <section aria-label="Visão geral da oficina" className="space-y-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="text-2xl font-semibold">Visão geral da oficina</h2><p className="mt-1 text-sm text-muted-foreground">Últimos 30 dias · dados registados na Oficina Vale</p></div>
      <button onClick={() => report.refetch()} disabled={report.isFetching} className="rounded-md border border-border px-4 py-2 text-sm disabled:opacity-50">{report.isFetching ? "A atualizar…" : "Atualizar dados"}</button>
    </div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {[
        ["Serviços realizados", String(r.completed), delta(r.completed, r.previous_completed)],
        ["Novos clientes", String(r.new_clients), delta(r.new_clients, r.previous_clients)],
        ["Serviços pendentes", String(r.pending), `${r.overdue} com data prevista ultrapassada · total atual`],
        ["Recebido online", formatCents(r.paid_cents), "Só pagamentos reais confirmados · não inclui testes"],
      ].map(([label, value, detail]) => <div key={label} className="rounded-lg border border-border bg-surface/40 p-5"><p className="text-sm text-muted-foreground">{label}</p><p className="mt-3 text-3xl font-semibold tracking-tight">{value}</p><p className="mt-2 text-xs text-muted-foreground">{detail}</p></div>)}
    </div>
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="rounded-lg border border-border p-5"><h3 className="font-semibold">Atividade nos últimos 6 meses</h3><p className="mt-1 text-xs text-muted-foreground">Serviços concluídos e contas de clientes criadas</p>
        <div className="mt-5 space-y-4">{r.months.map((m) => <div key={m.month}><div className="mb-1 flex justify-between gap-2 text-xs"><span>{new Date(`${m.month}-01T12:00:00`).toLocaleDateString("pt-PT", { month: "short", year: "numeric" })}</span><span>{m.completed} serviços · {m.clients} clientes</span></div><div className="h-2 overflow-hidden rounded-full bg-surface"><div className="h-full rounded-full bg-brand" style={{width:`${m.completed / max * 100}%`}} /></div></div>)}</div>
      </section>
      <section className="rounded-lg border border-border p-5"><h3 className="font-semibold">Serviços mais realizados</h3><p className="mt-1 text-xs text-muted-foreground">Últimos 30 dias · cada registo conta como um serviço</p><div className="mt-4 divide-y divide-border">{r.top_services.map((s) => <div key={s.service} className="flex justify-between gap-3 py-3 text-sm"><span>{s.service}</span><span className="font-semibold">{s.count}</span></div>)}</div>{r.top_services.length === 0 && <p className="mt-5 text-sm text-muted-foreground">Ainda não há serviços realizados neste período.</p>}</section>
    </div>
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="rounded-lg border border-border p-5"><h3 className="font-semibold">A acompanhar</h3><dl className="mt-3 divide-y divide-border">{[["Faturas por pagar", `${r.unpaid_invoices} · ${formatCents(r.unpaid_cents)}`], ["Faturas sem entrega assinalada", String(r.undelivered)], ["Clientes registados", String(r.total_clients)]].map(([label,value]) => <div key={label} className="flex justify-between gap-3 py-3 text-sm"><dt>{label}</dt><dd className="shrink-0 font-semibold">{value}</dd></div>)}</dl><p className="mt-3 text-xs text-muted-foreground">Faturas: total atual, excluindo testes. Valores online não representam a faturação total nem o lucro da oficina.</p><Link to="/admin" search={{tab:"pagamentos"}} className="mt-4 inline-block text-sm font-semibold text-brand">Ver pagamentos →</Link></section>
      <section className="rounded-lg border border-border p-5"><h3 className="font-semibold">Próximos trabalhos pendentes</h3><p className="mt-1 text-xs text-muted-foreground">Primeiro os trabalhos com a data prevista mais antiga</p><div className="mt-4 space-y-3">{r.pending_work.map((w) => <Link key={w.id} to="/admin" search={{tab:"clientes",client:w.customer_id,section:"pendentes"}} className="block rounded-md bg-surface/40 p-3"><p className="text-sm font-medium">{w.service}</p><p className="mt-1 text-xs text-muted-foreground">{w.customer} · {w.car}{w.plate ? ` · ${w.plate}` : ""}</p><p className="mt-1 text-xs text-brand">{new Date(`${w.service_date}T12:00:00`).toLocaleDateString("pt-PT")} · Ver cliente →</p></Link>)}</div>{r.pending_work.length === 0 && <p className="mt-5 text-sm text-muted-foreground">Sem trabalhos pendentes.</p>}</section>
    </div>
    <p className="text-xs text-muted-foreground">Use a evolução dos serviços e dos novos clientes para acompanhar a procura. Reveja os trabalhos atrasados e as faturas sem entrega assinalada. Estes indicadores não incluem reservas do Google Calendar nem pagamentos fora do site.</p>
  </section>;
}