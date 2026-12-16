import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, Clock } from "lucide-react";
import { confirmPayment } from "@/lib/payments.functions";
import { getStripeEnvironment } from "@/lib/stripe";
import { formatCents } from "@/lib/payment-amounts";

export const Route = createFileRoute("/pagamento")({
  validateSearch: (search: Record<string, unknown>): { session_id?: string } => {
    const id = search["session_id"];
    return typeof id === "string" && /^cs_[A-Za-z0-9_]+$/.test(id) ? { session_id: id } : {};
  },
  head: () => ({
    meta: [
      { title: "Pagamento — Oficina Vale" },
      { name: "description", content: "Estado do seu pagamento na Oficina Vale." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PaymentReturn,
});

function PaymentReturn() {
  const { session_id: sessionId } = Route.useSearch();
  const confirm = useServerFn(confirmPayment);
  const result = useQuery({
    queryKey: ["payment-return", sessionId],
    enabled: !!sessionId,
    queryFn: () => confirm({ data: { sessionId: sessionId ?? "", environment: getStripeEnvironment() } }),
    refetchInterval: (q) => (q.state.data?.status === "pending" ? 4000 : false),
  });
  const status = !sessionId ? "unknown" : (result.data?.status ?? "loading");
  const paid = status === "paid";

  return (
    <div className="min-h-dvh bg-background flex items-center justify-center p-6 text-center">
      <div className="max-w-md">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-brand/15">
          {paid ? <Check className="h-7 w-7 text-brand" /> : <Clock className="h-7 w-7 text-brand" />}
        </div>
        <h1 className="mt-4 text-2xl font-bold text-foreground">
          {paid ? "Pagamento recebido" : status === "loading" ? "A confirmar o pagamento…" : status === "pending" ? "Pagamento em processamento" : "Não encontrámos este pagamento"}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {paid
            ? `Obrigado.${result.data?.amountCents != null ? ` Recebemos ${formatCents(result.data.amountCents)}.` : ""} A oficina já foi informada.`
            : status === "pending"
              ? "Se pagou com MB WAY, confirme o pedido na app. Esta página atualiza sozinha."
              : status === "unknown"
                ? "Se já pagou, contacte a oficina: reservas@oficinavale.com."
                : ""}
        </p>
        <div className="mt-6 flex justify-center gap-4 text-sm">
          <Link to="/" className="text-brand">Voltar ao site</Link>
          <Link to="/conta" className="text-muted-foreground hover:text-foreground">A minha conta</Link>
        </div>
      </div>
    </div>
  );
}
