import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useSignOut } from "@/lib/use-sign-out";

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
    queryFn: async () => (await supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle()).data,
  });
  const isAdmin = useQuery({
    queryKey: ["is-admin", user.id],
    queryFn: async () => (await supabase.rpc("has_role", { _user_id: user.id, _role: "admin" })).data === true,
  });
  const records = useQuery({
    queryKey: ["records", user.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("service_records").select("*").eq("customer_id", user.id).order("service_date", { ascending: false });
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

        <div className="mt-8 space-y-3">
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
              {r.notes && <p className="mt-2 text-sm text-muted-foreground">{r.notes}</p>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
