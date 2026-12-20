import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useSignOut } from "@/lib/use-sign-out";
import { InvoicePayButton } from "@/components/PaymentDialog";
import { formatCents } from "@/lib/payment-amounts";
import { CustomerVehicles } from "@/components/CustomerVehicles";
import { RecordPhotos } from "@/components/RecordPhotos";
import { invoiceNumberLabel } from "@/lib/payment-notice";

export const Route = createFileRoute("/_authenticated/conta")({
  head: () => ({
    meta: [
      { title: "A minha conta — Oficina Vale" },
      { name: "description", content: "Histórico de serviços do seu carro na Oficina Vale." },
      { property: "og:title", content: "A minha conta — Oficina Vale" },
      { property: "og:description", content: "Histórico de serviços na Oficina Vale." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ContaPage,
});

const eur = (n: number | null) => (n == null ? "—" : `${Number(n).toFixed(2).replace(".", ",")} €`);

function ContaPage() {
  const { user } = Route.useRouteContext();
  const signOut = useSignOut();
  const profile = useQuery({
    queryKey: ["profile", user.id],
    queryFn: async () => (await supabase.from("profiles").select("full_name,phone,email").eq("id", user.id).maybeSingle()).data,
  });
  const isAdmin = useQuery({
    queryKey: ["is-admin", user.id],
    queryFn: async () => (await supabase.rpc("has_role", { _user_id: user.id, _role: "admin" })).data === true,
  });
  const records = useQuery({
    queryKey: ["records", user.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("service_records").select("*").eq("customer_id", user.id).eq("work_status", "completed").order("service_date", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const payments = useQuery({
    queryKey: ["payments", user.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("payments").select("id,kind,description,amount_cents,status,created_at,paid_at,invoice_number").eq("user_id", user.id).order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  return (
    <div className="min-h-dvh bg-background px-4 py-10">
      <div className="mx-auto max-w-3xl">
        <div className="flex items-center justify-between gap-3">
          <Link to="/" className="text-sm text-muted-foreground hover:text-foreground">← Site</Link>
          <button onClick={signOut} className="text-sm text-muted-foreground hover:text-foreground">Sair</button>
        </div>
        <h1 className="mt-6 text-3xl font-bold text-foreground">Olá{profile.data?.full_name ? `, ${profile.data.full_name}` : ""}</h1>
        <p className="mt-1 text-sm text-muted-foreground">Histórico de serviços feitos ao seu carro.</p>
        {isAdmin.data && (
          <div className="mt-6 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg border border-brand/40 bg-brand/10 p-4">
            <div className="min-w-0">
              <div className="font-semibold text-foreground">Conta de administrador</div>
              <div className="text-sm text-muted-foreground">Gerir pacotes, preços das carrinhas e clientes.</div>
            </div>
            <Link to="/admin" className="shrink-0 h-10 inline-flex items-center rounded-md bg-brand px-4 text-sm font-semibold text-brand-foreground">Painel admin</Link>
          </div>
        )}

        <ProfileForm userId={user.id} initial={profile.data ?? null} />
        <CustomerVehicles customerId={user.id} title="Os meus carros" />

        {(payments.data?.length ?? 0) > 0 && (
          <>
            <h2 className="mt-10 text-xl font-semibold text-foreground">Pagamentos</h2>
            <div className="mt-4 space-y-3">
              {payments.data?.map((p) => (
                <div key={p.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg border border-border bg-surface/40 p-4">
                  <div className="min-w-0">
                    <div className="whitespace-pre-line font-semibold text-foreground">{p.description}</div>
                    <div className="text-sm text-muted-foreground">
                      Fatura nº {invoiceNumberLabel(p.invoice_number)} · {formatCents(p.amount_cents)} · {p.status === "paid" ? `Pago em ${new Date(p.paid_at ?? p.created_at).toLocaleDateString("pt-PT")}` : "Por pagar"}
                    </div>
                  </div>
                  {p.status !== "paid" && p.kind === "invoice" && <InvoicePayButton paymentId={p.id} />}
                </div>
              ))}
            </div>
          </>
        )}

        <h2 className="mt-10 text-xl font-semibold text-foreground">Serviços</h2>
        <div className="mt-4 space-y-3">
          {records.isLoading && <p className="text-sm text-muted-foreground">A carregar…</p>}
          {records.data?.length === 0 && (
            <div className="rounded-lg border border-border p-6 text-sm text-muted-foreground">
              Ainda não há serviços registados na sua conta. Após a próxima visita à oficina, o histórico aparece aqui.
            </div>
          )}
          {records.data?.map((r) => (
            <div key={r.id} className="rounded-lg border border-border bg-surface/40 p-4">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3">
                <div className="min-w-0">
                  <div className="font-semibold text-foreground truncate">{r.service}</div>
                  <div className="text-sm text-muted-foreground">{r.car}{r.plate ? ` · ${r.plate}` : ""}</div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-sm font-semibold text-brand">{eur(r.price)}</div>
                  <div className="text-xs text-muted-foreground">{new Date(r.service_date).toLocaleDateString("pt-PT")}</div>
                </div>
              </div>
              {r.notes && <p className="mt-2 whitespace-pre-line text-sm text-muted-foreground">{r.notes}</p>}
              <RecordPhotos paths={r.photos} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

type ProfileData = { full_name: string | null; phone: string | null; email: string | null } | null;
const inp = "h-10 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground";

function ProfileForm({ userId, initial }: { userId: string; initial: ProfileData }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ full_name: "", phone: "", email: "" });
  useEffect(() => {
    if (initial) setF({ full_name: initial.full_name ?? "", phone: initial.phone ?? "", email: initial.email ?? "" });
  }, [initial]);
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("profiles").update({
        full_name: f.full_name.trim() || null, phone: f.phone.trim() || null, email: f.email.trim() || null,
      }).eq("id", userId);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["profile", userId] }),
  });
  return (
    <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="mt-8 rounded-lg border border-border p-4">
      <h2 className="text-xl font-semibold text-foreground">Os meus dados</h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <label className="text-xs text-muted-foreground">Nome<input className={inp} value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></label>
        <label className="text-xs text-muted-foreground">Telefone<input type="tel" className={inp} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
        <label className="text-xs text-muted-foreground">Email de contacto<input type="email" className={inp} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
      </div>
      <div className="mt-4 flex items-center gap-3">
        <button disabled={save.isPending} className="h-10 rounded-md bg-brand px-4 text-sm font-semibold text-brand-foreground disabled:opacity-60">Guardar dados</button>
        {save.isSuccess && <span className="text-sm text-brand">Guardado.</span>}
        {save.isError && <span className="text-sm text-destructive">Não foi possível guardar.</span>}
      </div>
    </form>
  );
}
