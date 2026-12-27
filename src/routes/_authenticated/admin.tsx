import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";
import { zodValidator } from "@tanstack/zod-adapter";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { completedWorkUpdate } from "@/lib/service-work";
import { supabase } from "@/integrations/supabase/client";
import { useSignOut } from "@/lib/use-sign-out";
import { useServerFn } from "@tanstack/react-start";
import { formatCents } from "@/lib/payment-amounts";
import { adminCreateUser, adminDeleteUser } from "@/lib/admin-users.functions";
import { invoiceDescription, invoiceTotalCents, suggestedInvoiceAmount, type InvoiceLine } from "@/lib/invoice-lines";
import { CustomerVehicles, useCustomerVehicles } from "@/components/CustomerVehicles";
import { normalizeVehicle } from "@/lib/customer-vehicles";
import { RecordPhotos, uploadPhotos } from "@/components/RecordPhotos";
import { GalleryAdmin } from "@/components/GalleryAdmin";
import { setInvoiceDelivery } from "@/lib/payments.functions";
import { invoiceNumberLabel } from "@/lib/payment-notice";
import { GarageDashboard } from "@/components/GarageDashboard";

export const Route = createFileRoute("/_authenticated/admin")({
  validateSearch: zodValidator(z.object({ tab: z.string().optional(), client: z.string().optional(), section: z.string().optional() })),
  head: () => ({
    meta: [
      { title: "Administração — Oficina Vale" },
      { name: "description", content: "Gestão de pacotes, preços e clientes da Oficina Vale." },
      { property: "og:title", content: "Administração — Oficina Vale" },
      { property: "og:description", content: "Área de administração." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminPage,
});

const field = "h-10 rounded-md border border-border bg-background px-3 text-sm text-foreground w-full";
const btn = "h-10 px-4 rounded-md bg-brand text-brand-foreground text-sm font-semibold disabled:opacity-60";

function AdminPage() {
  const { user } = Route.useRouteContext();
  const signOut = useSignOut();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const tab = search.tab ?? "dashboard";
  const setTab = (tab: string) => navigate({ search: (prev) => ({ ...prev, tab }) });
  const role = useQuery({
    queryKey: ["is-admin", user.id],
    queryFn: async () => (await supabase.rpc("has_role", { _user_id: user.id, _role: "admin" })).data === true,
  });

  if (role.isLoading) return <div className="min-h-dvh bg-background p-10 text-muted-foreground">A carregar…</div>;
  if (!role.data)
    return (
      <div className="min-h-dvh bg-background flex items-center justify-center p-6 text-center">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Sem acesso</h1>
          <p className="mt-2 text-sm text-muted-foreground">Esta conta não é de administrador.</p>
          <Link to="/conta" className="mt-4 inline-block text-brand">Ir para a minha conta</Link>
        </div>
      </div>
    );

  return (
    <div className="min-h-dvh bg-background px-4 py-8">
      <div className="mx-auto max-w-5xl">
        <div className="flex items-center justify-between gap-3">
          <Link to="/" className="text-sm text-muted-foreground hover:text-foreground">← Site</Link>
          <button onClick={signOut} className="text-sm text-muted-foreground hover:text-foreground">Sair</button>
        </div>
        <h1 className="mt-4 text-3xl font-bold text-foreground">Administração</h1>
        <div className="mt-6 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-border [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {(["dashboard", "pacotes", "carrinhas", "clientes", "pagamentos", "galeria"] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={`shrink-0 px-4 py-2 text-sm font-medium capitalize border-b-2 -mb-px ${tab === t ? "border-brand text-foreground" : "border-transparent text-muted-foreground"}`}>
              {t === "dashboard" ? "Visão geral" : t === "pacotes" ? "Pacotes" : t === "carrinhas" ? "Carrinhas" : t === "clientes" ? "Clientes" : t === "pagamentos" ? "Pagamentos" : "Galeria"}
            </button>
          ))}
        </div>
        <div className="mt-6">
          {tab === "dashboard" && <GarageDashboard />}
          {tab === "pacotes" && <Packages />}
          {tab === "carrinhas" && <VanRates />}
          {tab === "clientes" && <Customers />}
          {tab === "pagamentos" && <Payments />}
          {tab === "galeria" && <GalleryAdmin />}
        </div>
      </div>
    </div>
  );
}

const KIND_LABEL: Record<string, string> = { van_deposit: "Caução carrinha", van_rental: "Aluguer carrinha", service: "Serviços", invoice: "Fatura" };

function PaymentStatus({ status, environment }: { status: string; environment: string | null }) {
  return (
    <span className={`text-xs font-semibold ${status === "paid" ? "text-brand" : "text-muted-foreground"}`}>
      {status === "paid" ? "Pago" : status === "failed" ? "Falhou" : "Por pagar"}
      {environment === "sandbox" && status === "paid" ? " (teste)" : ""}
    </span>
  );
}

function DeliverySelect({ id, value }: { id: string; value: string | null }) {
  const qc = useQueryClient();
  const fn = useServerFn(setInvoiceDelivery);
  const save = useMutation({
    mutationFn: async (v: string) => {
      const r = await fn({ data: { paymentId: id, deliveredVia: v === "mao" || v === "digital" ? v : null } });
      if (!r.ok) throw new Error(r.error);
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["admin-payments"] }); qc.invalidateQueries({ queryKey: ["admin-invoices"] }); },
  });
  return (
    <label className="block text-xs text-muted-foreground">Fatura entregue
      <select aria-label="Entrega da fatura" disabled={save.isPending} value={value ?? ""} onChange={(e) => save.mutate(e.target.value)} className="mt-1 block h-9 rounded-md border border-border bg-background px-2 text-xs text-foreground">
        <option value="">Por entregar</option>
        <option value="mao">Entregue em mão</option>
        <option value="digital">Entregue digital</option>
      </select>
      {save.isError && <span role="alert" className="text-destructive">{save.error.message}</span>}
    </label>
  );
}

function Payments() {
  const list = useQuery({
    queryKey: ["admin-payments"],
    queryFn: async () => (await supabase.from("payments").select("id,kind,description,amount_cents,status,environment,customer_name,customer_phone,customer_email,created_at,invoice_number,plate,delivered_via,profiles(full_name)").order("created_at", { ascending: false }).limit(200)).data ?? [],
  });
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted-foreground">Últimos pagamentos online: cauções, alugueres, serviços e faturas. Para criar uma fatura, abra o cliente em Clientes.</p>
      {list.data?.length === 0 && <p className="text-sm text-muted-foreground">Ainda não há pagamentos.</p>}
      {list.data?.map((p) => (
        <div key={p.id} className="rounded-md border border-border p-3 grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <div className="min-w-0">
            <div className="text-sm font-medium text-foreground">Fatura nº {invoiceNumberLabel(p.invoice_number)} · {KIND_LABEL[p.kind] ?? p.kind} · {formatCents(p.amount_cents)}</div>
            <div className="text-sm text-foreground">Cliente: {p.customer_name || p.profiles?.full_name || "—"} · Matrícula: {p.plate || "—"}</div>
            <div className="whitespace-pre-line text-xs text-muted-foreground">{p.description}</div>
            <div className="text-xs text-muted-foreground">{new Date(p.created_at).toLocaleString("pt-PT")}{p.customer_phone ? ` · ${p.customer_phone}` : ""}{p.customer_email ? ` · ${p.customer_email}` : ""}</div>
          </div>
          <div className="space-y-2 text-right">
            <PaymentStatus status={p.status} environment={p.environment} />
            <DeliverySelect id={p.id} value={p.delivered_via} />
          </div>
        </div>
      ))}
    </div>
  );
}

function CustomerInvoices({ id, customer, mode }: { id: string; mode: "list" | "create"; customer: { full_name: string | null; email: string | null; phone: string | null } }) {
  const qc = useQueryClient();
  const [description, setDescription] = useState("");
  const [vehicleId, setVehicleId] = useState("");
  const cars = useCustomerVehicles(id);
  const emptyLine = (): InvoiceLine => ({ packageId: "", sku: "", name: "", amount: "" });
  const [lines, setLines] = useState<InvoiceLine[]>([emptyLine()]);
  const pkgs = useQuery({
    queryKey: ["admin-packages"],
    queryFn: async () => (await supabase.from("service_packages").select("id,sku,name,price_label,note,sort_order,active").order("sort_order")).data ?? [],
  });
  const total = invoiceTotalCents(lines);
  const updateLine = (index: number, patch: Partial<InvoiceLine>) => setLines((current) => current.map((line, i) => i === index ? { ...line, ...patch } : line));
  const list = useQuery({
    queryKey: ["admin-invoices", id],
    enabled: mode === "list",
    queryFn: async () => {
      const { data, error } = await supabase.from("payments").select("id,kind,description,amount_cents,status,environment,created_at,invoice_number,delivered_via").eq("user_id", id).eq("kind", "invoice").order("created_at", { ascending: false });
      if (error) throw new Error("Não foi possível carregar as faturas.");
      return data ?? [];
    },
  });
  const refresh = () => { qc.invalidateQueries({ queryKey: ["garage-dashboard"] }); qc.invalidateQueries({ queryKey: ["admin-invoices", id] }); qc.invalidateQueries({ queryKey: ["admin-payments"] }); };
  const add = useMutation({
    mutationFn: async () => {
      const cents = invoiceTotalCents(lines);
      if (cents == null || cents < 50) throw new Error("Escolha os serviços e indique preços válidos, com um total de pelo menos 0,50 €.");
      const car = cars.data?.find((c) => c.id === vehicleId);
      const title = [description, car ? `${car.name}${car.plate ? ` · ${car.plate}` : ""}` : ""].filter(Boolean).join(" — ");
      const { error } = await supabase.from("payments").insert({ user_id: id, kind: "invoice", description: invoiceDescription(title, lines), amount_cents: cents, customer_name: customer.full_name, customer_email: customer.email, customer_phone: customer.phone, car: car?.name ?? null, plate: car?.plate || null });
      if (error) throw new Error("Não foi possível criar a fatura.");
    },
    onSuccess: () => { setDescription(""); setLines([emptyLine()]); refresh(); qc.invalidateQueries({ queryKey: ["payments", id] }); },
  });
  const del = useMutation({
    mutationFn: async (pid: string) => { const { error } = await supabase.from("payments").delete().eq("id", pid); if (error) throw error; },
    onSuccess: refresh,
  });
  return (
    <div className="mt-8">
      <h3 className="text-lg font-semibold text-foreground">{mode === "create" ? "Criar fatura" : "Faturas emitidas"}</h3>
      {mode === "create" && <>
      <form onSubmit={(e) => { e.preventDefault(); add.mutate(); }} className="mt-3 rounded-lg border border-border p-4 space-y-3">
        <input aria-label="Descrição da fatura" placeholder="Descrição opcional (ex.: Renault Clio 12-AB-34)" className={field} value={description} onChange={(e) => setDescription(e.target.value)} />
        <select aria-label="Carro da fatura" className={field} value={vehicleId} onChange={(e) => setVehicleId(e.target.value)}>
          <option value="">Sem carro / escolher carro guardado (opcional)</option>
          {cars.data?.map((car) => <option key={car.id} value={car.id}>{car.name}{car.plate ? ` · ${car.plate}` : ""}</option>)}
        </select>
        {lines.map((line, index) => (
          <div key={index} className="rounded-md border border-border p-3 space-y-2">
            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_140px_auto]">
              <label className="min-w-0 text-xs text-muted-foreground">Serviço {index + 1}
                <select aria-label={`Serviço da fatura ${index + 1}`} className={field} value={line.packageId} onChange={(e) => {
                  const pkg = pkgs.data?.find((p) => p.id === e.target.value);
                  updateLine(index, pkg ? { packageId: pkg.id, sku: pkg.sku ?? "", name: pkg.name, amount: suggestedInvoiceAmount(pkg.price_label) } : emptyLine());
                }}>
                  <option value="">Outro serviço / valor manual</option>
                  {pkgs.data?.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{p.sku ? `${p.sku} — ` : ""}{p.name} · {p.price_label}</option>)}
                </select>
              </label>
              <label className="text-xs text-muted-foreground">Preço € (IVA incl.)
                <input required aria-label={`Preço do serviço ${index + 1}`} inputMode="decimal" className={field} value={line.amount} onChange={(e) => updateLine(index, { amount: e.target.value })} />
              </label>
              <button type="button" aria-label={`Remover serviço ${index + 1}`} disabled={lines.length === 1 || add.isPending} onClick={() => setLines((current) => current.filter((_, i) => i !== index))} className="self-end h-10 px-2 text-xs text-muted-foreground disabled:opacity-40">Remover</button>
            </div>
            {!line.packageId && <input required aria-label={`Nome do serviço ${index + 1}`} placeholder="Descrição do serviço" className={field} value={line.name} onChange={(e) => updateLine(index, { name: e.target.value })} />}
          </div>
        ))}
        <button type="button" onClick={() => setLines((current) => [...current, emptyLine()])} disabled={add.isPending} className="text-sm font-semibold text-brand">+ Adicionar serviço</button>
        <p className="text-xs text-muted-foreground">Os preços incluem IVA. Confirme os valores «desde» e ajuste o preço de cada serviço antes de criar a fatura.</p>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
          <p className="font-semibold text-foreground" aria-live="polite">Total (IVA incluído): {total == null ? "—" : formatCents(total)}</p>
          <button disabled={add.isPending || total == null || total < 50} className={btn}>{add.isPending ? "A criar…" : "Criar fatura"}</button>
        </div>
      </form>
      {add.isError && <p className="mt-2 text-sm text-destructive">{add.error.message}</p>}
      <p className="mt-2 text-xs text-muted-foreground">O cliente vê a fatura na Área cliente e paga com cartão ou MB WAY.</p>
      {add.isSuccess && <p role="status" className="mt-2 text-sm text-brand">Fatura criada. Consulte-a no separador Faturas.</p>}
      </>}
      {mode === "list" && <div className="mt-3 space-y-2">
        <p className="text-xs text-muted-foreground">Faturas já criadas, pagas ou por pagar. Para emitir uma nova, use Criar fatura.</p>
        {list.isPending && <p className="text-sm text-muted-foreground">A carregar faturas…</p>}
        {list.isError && <p role="alert" className="text-sm text-destructive">{list.error.message}</p>}
        {list.data?.length === 0 && <p className="text-sm text-muted-foreground">Sem faturas emitidas para este cliente.</p>}
        {del.isError && <p role="alert" className="text-sm text-destructive">Não foi possível apagar a fatura.</p>}
        {list.data?.map((p) => (
          <div key={p.id} className="rounded-md border border-border p-3 grid grid-cols-[minmax(0,1fr)_auto] gap-2 items-center">
            <div className="min-w-0">
              <div className="whitespace-pre-line text-sm font-medium text-foreground">{p.description}</div>
              <div className="text-xs text-muted-foreground">Fatura nº {invoiceNumberLabel(p.invoice_number)} · {KIND_LABEL[p.kind] ?? p.kind} · {formatCents(p.amount_cents)} · {new Date(p.created_at).toLocaleDateString("pt-PT")}</div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-3">
              <DeliverySelect id={p.id} value={p.delivered_via} />
              <PaymentStatus status={p.status} environment={p.environment} />
              {p.status !== "paid" && <button onClick={() => { if (confirm("Apagar esta fatura?")) del.mutate(p.id); }} className="text-xs text-muted-foreground hover:text-foreground">Apagar</button>}
            </div>
          </div>
        ))}
      </div>}
    </div>
  );
}

type Pkg = { id: string; sku: string | null; name: string; price_label: string; note: string | null; sort_order: number; active: boolean };

function Packages() {
  const qc = useQueryClient();
  const list = useQuery({
    queryKey: ["admin-packages"],
    queryFn: async () => (await supabase.from("service_packages").select("id,sku,name,price_label,note,sort_order,active").order("sort_order")).data ?? [],
  });
  const save = useMutation({
    mutationFn: async (p: Pkg) => {
      const { error } = await supabase.from("service_packages").update({ sku: p.sku?.trim().toUpperCase() || null, name: p.name, price_label: p.price_label, note: p.note || null, sort_order: p.sort_order, active: p.active }).eq("id", p.id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-packages"] }),
  });
  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("service_packages").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-packages"] }),
  });
  const add = useMutation({
    mutationFn: async () => {
      const max = Math.max(0, ...(list.data ?? []).map((p) => p.sort_order));
      const { error } = await supabase.from("service_packages").insert({ name: "Novo serviço", price_label: "", sort_order: max + 1, sku: `SRV-${String(max + 1).padStart(3, "0")}-${Date.now().toString(36).slice(-3).toUpperCase()}` });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-packages"] }),
  });

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">Estes serviços e preços aparecem em "Marcar Serviço". Escreva o preço como quer que apareça, ex.: "desde 189,90 €" (IVA incluído).</p>
      {save.isError && <p className="text-sm text-destructive">Não foi possível guardar — o SKU tem de ser único.</p>}
      {list.data?.map((p) => <PackageRow key={p.id} pkg={p} onSave={(x) => save.mutate(x)} onDelete={() => { if (confirm(`Apagar "${p.name}"?`)) del.mutate(p.id); }} />)}
      <button onClick={() => add.mutate()} className={btn}>+ Adicionar serviço</button>
    </div>
  );
}

function PackageRow({ pkg, onSave, onDelete }: { pkg: Pkg; onSave: (p: Pkg) => void; onDelete: () => void }) {
  const [p, setP] = useState(pkg);
  const dirty = JSON.stringify(p) !== JSON.stringify(pkg);
  return (
    <div className="rounded-lg border border-border p-3 grid gap-2 sm:grid-cols-[110px_2fr_1.3fr_2fr_70px_auto] items-center">
      <input aria-label="SKU" placeholder="SKU" className={`${field} font-mono uppercase`} value={p.sku ?? ""} onChange={(e) => setP({ ...p, sku: e.target.value })} />
      <input aria-label="Nome" className={field} value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} />
      <input aria-label="Preço" placeholder="Preço" className={field} value={p.price_label} onChange={(e) => setP({ ...p, price_label: e.target.value })} />
      <input aria-label="Nota" placeholder="Nota (opcional)" className={field} value={p.note ?? ""} onChange={(e) => setP({ ...p, note: e.target.value })} />
      <input aria-label="Ordem" type="number" className={field} value={p.sort_order} onChange={(e) => setP({ ...p, sort_order: Number(e.target.value) })} />
      <div className="flex items-center gap-2">
        <label className="flex items-center gap-1 text-xs text-muted-foreground"><input type="checkbox" checked={p.active} onChange={(e) => setP({ ...p, active: e.target.checked })} />Visível</label>
        <button disabled={!dirty} onClick={() => onSave(p)} className={btn}>Guardar</button>
        <button onClick={onDelete} className="text-xs text-muted-foreground hover:text-foreground">Apagar</button>
      </div>
    </div>
  );
}

function VanRates() {
  const qc = useQueryClient();
  const list = useQuery({
    queryKey: ["admin-van-rates"],
    queryFn: async () => (await supabase.from("van_rates").select("tier,rate_weekday,rate_weekend,deposit").order("tier", { ascending: false })).data ?? [],
  });
  const save = useMutation({
    mutationFn: async (r: { tier: string; rate_weekday: number; rate_weekend: number; deposit: number }) => {
      const { error } = await supabase.from("van_rates").update({ rate_weekday: r.rate_weekday, rate_weekend: r.rate_weekend, deposit: r.deposit, updated_at: new Date().toISOString() }).eq("tier", r.tier);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-van-rates"] }),
  });
  return (
    <div className="space-y-3">
      {list.data?.map((r) => <VanRow key={r.tier} r={{ ...r, rate_weekday: Number(r.rate_weekday), rate_weekend: Number(r.rate_weekend), deposit: Number(r.deposit) }} onSave={(x) => save.mutate(x)} />)}
      {save.isSuccess && <p className="text-sm text-brand">Guardado.</p>}
    </div>
  );
}

const VAN_LABELS: Record<string, string> = { premium: "Premium", economica: "Económica", compacta: "Compacta", sete_lugares: "7 lugares" };

function VanRow({ r, onSave }: { r: { tier: string; rate_weekday: number; rate_weekend: number; deposit: number }; onSave: (x: typeof r) => void }) {
  const [v, setV] = useState(r);
  const daily = r.tier === "sete_lugares";
  return (
    <div className="rounded-lg border border-border p-4">
      <div className="font-semibold text-foreground">{VAN_LABELS[r.tier] ?? r.tier}</div>
      <div className={daily ? "mt-3 grid gap-3 sm:grid-cols-3 items-end" : "mt-3 grid gap-3 sm:grid-cols-4 items-end"}>
        <label className="text-xs text-muted-foreground">€/{daily ? "dia" : "h"} dias úteis<input type="number" step={daily ? 1 : 0.5} className={field} value={v.rate_weekday} onChange={(e) => setV({ ...v, rate_weekday: Number(e.target.value) })} /></label>
        {!daily && <label className="text-xs text-muted-foreground">€/h fim de semana/feriado<input type="number" step={0.5} className={field} value={v.rate_weekend} onChange={(e) => setV({ ...v, rate_weekend: Number(e.target.value) })} /></label>}
        <label className="text-xs text-muted-foreground">Caução €<input type="number" className={field} value={v.deposit} onChange={(e) => setV({ ...v, deposit: Number(e.target.value) })} /></label>
        <button onClick={() => onSave(v)} className={btn}>Guardar</button>
      </div>
    </div>
  );
}

function Customers() {
  const { user } = Route.useRouteContext();
  const qc = useQueryClient();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const selected = search.client ?? null;
  const setSelected = (client: string | null) => navigate({ search: (prev) => ({ ...prev, client: client ?? undefined, section: "dados" }) });
  const section = search.section ?? "dados";
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const emptyUser = { full_name: "", email: "", phone: "", password: "" };
  const [nu, setNu] = useState(emptyUser);
  const createFn = useServerFn(adminCreateUser);
  const deleteFn = useServerFn(adminDeleteUser);
  const list = useQuery({
    queryKey: ["admin-customers"],
    queryFn: async () => (await supabase.from("profiles").select("id,full_name,email,phone,created_at").order("created_at", { ascending: false })).data ?? [],
  });
  const create = useMutation({
    mutationFn: async () => {
      const r = await createFn({ data: nu });
      if (!r.ok) throw new Error(r.error);
    },
    onSuccess: () => { setNu(emptyUser); setAdding(false); qc.invalidateQueries({ queryKey: ["admin-customers"] }); },
  });
  const remove = useMutation({
    mutationFn: async (userId: string) => {
      const r = await deleteFn({ data: { userId } });
      if (!r.ok) throw new Error(r.error);
    },
    onSuccess: () => { setSelected(null); qc.invalidateQueries({ queryKey: ["admin-customers"] }); },
  });
  const filtered = (list.data ?? []).filter((c) => `${c.full_name ?? ""} ${c.email ?? ""} ${c.phone ?? ""}`.toLowerCase().includes(q.toLowerCase()));
  const current = list.data?.find((c) => c.id === selected);
  return (
    <div className="grid gap-6 md:grid-cols-[280px_minmax(0,1fr)]">
      <div className="min-w-0 space-y-2">
        <button onClick={() => setAdding((v) => !v)} className={`${btn} w-full`}>{adding ? "Cancelar" : "+ Novo utilizador"}</button>
        {adding && (
          <form onSubmit={(e) => { e.preventDefault(); create.mutate(); }} className="rounded-lg border border-border p-3 space-y-2">
            <input required aria-label="Nome" placeholder="Nome" className={field} value={nu.full_name} onChange={(e) => setNu({ ...nu, full_name: e.target.value })} />
            <input required type="email" aria-label="Email" placeholder="Email" className={field} value={nu.email} onChange={(e) => setNu({ ...nu, email: e.target.value })} />
            <input aria-label="Telefone" placeholder="Telefone (opcional)" className={field} value={nu.phone} onChange={(e) => setNu({ ...nu, phone: e.target.value })} />
            <input required minLength={8} aria-label="Palavra-passe temporária" placeholder="Palavra-passe temporária (mín. 8)" className={field} value={nu.password} onChange={(e) => setNu({ ...nu, password: e.target.value })} />
            <p className="text-xs text-muted-foreground">Entregue o email e a palavra-passe ao cliente para ele entrar na Área cliente.</p>
            {create.isError && <p className="text-sm text-destructive">{create.error.message}</p>}
            <button disabled={create.isPending} className={`${btn} w-full`}>{create.isPending ? "A criar…" : "Criar utilizador"}</button>
          </form>
        )}
        <input placeholder="Procurar cliente" className={field} value={q} onChange={(e) => setQ(e.target.value)} />
        <p className="text-xs text-muted-foreground">{list.data?.length ?? 0} clientes</p>
        <div className="max-h-64 md:max-h-[65vh] overflow-y-auto space-y-2 pr-1" aria-label="Lista de clientes">
        {filtered.map((c) => (
          <button key={c.id} onClick={() => setSelected(c.id)} className={`w-full text-left rounded-md border px-3 py-2 ${selected === c.id ? "border-brand bg-brand/10" : "border-border"}`}>
            <div className="text-sm font-medium text-foreground truncate">{c.full_name || "(sem nome)"}</div>
            <div className="text-xs text-muted-foreground truncate">{c.email}{c.phone ? ` · ${c.phone}` : ""}</div>
          </button>
        ))}
        </div>
      </div>
      <div className="min-w-0">
        {current ? (
          <>
            <div className="mb-5 border-b border-border pb-4">
              <h2 className="text-xl font-semibold text-foreground break-words">{current.full_name || current.email || "Cliente"}</h2>
              <p className="mt-1 text-sm text-muted-foreground break-words">{current.email}{current.phone ? ` · ${current.phone}` : ""}</p>
            </div>
            <Tabs value={section} onValueChange={(section) => navigate({ search: (prev) => ({ ...prev, section }) })}>
              <TabsList aria-label="Informações do cliente" className="grid h-auto w-full grid-cols-2 gap-1 bg-surface p-1 sm:grid-cols-3">
                <TabsTrigger value="dados">Dados do cliente</TabsTrigger>
                <TabsTrigger value="carros">Carros</TabsTrigger>
                <TabsTrigger value="historico">Serviços realizados</TabsTrigger>
                <TabsTrigger value="pendentes">Serviços pendentes</TabsTrigger>
                <TabsTrigger value="faturas">Faturas</TabsTrigger>
                <TabsTrigger value="criar-fatura">Criar fatura</TabsTrigger>
              </TabsList>
              <TabsContent value="dados" className="mt-5">
                <dl className="grid gap-5 rounded-lg border border-border p-5 sm:grid-cols-2">
                  <div><dt className="text-xs text-muted-foreground">Nome</dt><dd className="mt-1 text-sm">{current.full_name || "Não indicado"}</dd></div>
                  <div><dt className="text-xs text-muted-foreground">Telefone</dt><dd className="mt-1 text-sm">{current.phone || "Não indicado"}</dd></div>
                  <div className="sm:col-span-2"><dt className="text-xs text-muted-foreground">Email</dt><dd className="mt-1 break-words text-sm">{current.email || "Não indicado"}</dd></div>
                </dl>
                {current.id !== user.id && (
                  <details className="mt-8 border-t border-border pt-4">
                    <summary className="cursor-pointer text-sm text-muted-foreground">Gestão da conta</summary>
                    <p className="my-3 text-xs text-muted-foreground">Apagar a conta também apaga o histórico deste cliente. Esta ação não pode ser recuperada.</p>
                    {remove.isError && <p role="alert" className="mb-2 text-sm text-destructive">{remove.error.message}</p>}
                    <button disabled={remove.isPending} onClick={() => { if (confirm(`Apagar a conta de "${current.full_name || current.email}"? O histórico de serviços deste cliente também é apagado e não pode ser recuperado.`)) remove.mutate(current.id); }} className="h-10 px-4 rounded-md border border-destructive text-destructive text-sm font-semibold disabled:opacity-60">{remove.isPending ? "A apagar…" : "Apagar utilizador"}</button>
                  </details>
                )}
              </TabsContent>
              <TabsContent value="carros" className="mt-5"><CustomerVehicles key={`cars-${current.id}`} customerId={current.id} /></TabsContent>
              <TabsContent value="historico" className="mt-5"><CustomerRecords key={`records-${current.id}`} id={current.id} status="completed" /></TabsContent>
              <TabsContent value="pendentes" className="mt-5"><CustomerRecords key={`pending-${current.id}`} id={current.id} status="pending" /></TabsContent>
              <TabsContent value="faturas" className="mt-5"><CustomerInvoices key={`invoices-${current.id}`} id={current.id} customer={current} mode="list" /></TabsContent>
              <TabsContent value="criar-fatura" className="mt-5"><CustomerInvoices key={`new-invoice-${current.id}`} id={current.id} customer={current} mode="create" /></TabsContent>
            </Tabs>
          </>
        ) : <p className="text-sm text-muted-foreground">Escolha um cliente para ver e registar serviços.</p>}
      </div>
    </div>
  );
}

function CustomerRecords({ id, status }: { id: string; status: "pending" | "completed" }) {
  const qc = useQueryClient();
  const empty = { car: "", plate: "", service: "", sku: "", service_date: new Date().toISOString().slice(0, 10), price: "", notes: "" };
  const [f, setF] = useState(empty);
  const [vehicleId, setVehicleId] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editNotes, setEditNotes] = useState("");
  const cars = useCustomerVehicles(id);
  const pkgs = useQuery({
    queryKey: ["admin-packages"],
    queryFn: async () => (await supabase.from("service_packages").select("id,sku,name,price_label,note,sort_order,active").order("sort_order")).data ?? [],
  });
  const records = useQuery({
    queryKey: ["records", id, status],
    queryFn: async () => {
      const { data, error } = await supabase.from("service_records").select("*").eq("customer_id", id).eq("work_status", status).order("service_date", { ascending: status === "pending" }).order("id");
      if (error) throw error;
      return data ?? [];
    },
  });
  const add = useMutation({
    mutationFn: async () => {
      const vehicle = normalizeVehicle(f.car, f.plate);
      const { error: vehicleError } = await supabase.from("customer_vehicles").upsert({ customer_id: id, ...vehicle }, { onConflict: "customer_id,vehicle_key" });
      if (vehicleError) throw new Error("Não foi possível guardar o carro. O serviço não foi registado.");
      qc.invalidateQueries({ queryKey: ["customer-vehicles", id] });
      const photos = await uploadPhotos("service-photos", id, files);
      const { error } = await supabase.from("service_records").insert({
        photos, work_status: status,
        customer_id: id, car: vehicle.name, plate: vehicle.plate || null, service: f.service, sku: f.sku || null, service_date: f.service_date,
        price: f.price ? Number(f.price.replace(",", ".")) : null, notes: f.notes || null,
      });
      if (error) throw error;
    },
    onSuccess: () => { setF({ ...empty, car: f.car, plate: f.plate }); setFiles([]); qc.invalidateQueries({ queryKey: ["records", id] }); },
  });
  const addPhotos = useMutation({
    mutationFn: async (v: { rid: string; existing: string[]; files: File[] }) => {
      const photos = await uploadPhotos("service-photos", id, v.files);
      const { error } = await supabase.from("service_records").update({ photos: [...v.existing, ...photos] }).eq("id", v.rid);
      if (error) throw new Error("Não foi possível guardar as fotos.");
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["records", id] }); qc.invalidateQueries({ queryKey: ["garage-dashboard"] }); },
  });
  const edit = useMutation({
    mutationFn: async (rid: string) => {
      const { error } = await supabase.from("service_records").update({ notes: editNotes.trim() || null }).eq("id", rid);
      if (error) throw new Error("Não foi possível guardar as notas.");
    },
    onSuccess: () => { setEditingId(null); setEditNotes(""); qc.invalidateQueries({ queryKey: ["records", id] }); },
  });
  const complete = useMutation({
    mutationFn: async (rid: string) => {
      const { error } = await supabase.from("service_records").update(completedWorkUpdate(new Date())).eq("id", rid).eq("customer_id", id).eq("work_status", "pending").select("id").single();
      if (error) throw new Error("Não foi possível concluir o serviço. Atualize a página e tente novamente.");
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["records", id] }); qc.invalidateQueries({ queryKey: ["garage-dashboard"] }); },
  });
  const del = useMutation({
    mutationFn: async (r: { id: string; photos: string[] }) => {
      const { error } = await supabase.from("service_records").delete().eq("id", r.id);
      if (error) throw error;
      if (r.photos.length) await supabase.storage.from("service-photos").remove(r.photos);
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["records", id] }); qc.invalidateQueries({ queryKey: ["garage-dashboard"] }); },
  });
  return (
    <div>
      <h3 className="text-lg font-semibold text-foreground">{status === "pending" ? "Serviços pendentes" : "Serviços realizados"}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{status === "pending" ? "Registe o trabalho previsto. Quando estiver feito, marque-o como concluído para o mover para o histórico." : "Consulte o histórico ou registe um serviço já realizado."}</p>
      <details className="mt-4 rounded-lg border border-border" key={status}>
        <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-brand">{status === "pending" ? "+ Adicionar serviço pendente" : "+ Registar serviço realizado"}</summary>
      <form onSubmit={(e) => { e.preventDefault(); add.mutate(); }} className="border-t border-border p-4 grid gap-2 sm:grid-cols-2">
        <select aria-label="Carro do serviço" className={`${field} sm:col-span-2`} value={vehicleId} onChange={(e) => {
          const car = cars.data?.find((c) => c.id === e.target.value);
          setVehicleId(e.target.value);
          setF({ ...f, car: car?.name ?? "", plate: car?.plate ?? "" });
        }}>
          <option value="">Novo carro / introduzir dados</option>
          {cars.data?.map((car) => <option key={car.id} value={car.id}>{car.name}{car.plate ? ` · ${car.plate}` : ""}</option>)}
        </select>
        <input required placeholder="Carro (ex.: Renault Clio)" className={field} value={f.car} onChange={(e) => { setVehicleId(""); setF({ ...f, car: e.target.value }); }} />
        <input placeholder="Matrícula" className={field} value={f.plate} onChange={(e) => { setVehicleId(""); setF({ ...f, plate: e.target.value }); }} />
        <p className="text-xs text-muted-foreground sm:col-span-2">Os dados do carro ficam guardados ao registar o serviço.</p>
        <select required aria-label={status === "pending" ? "Serviço pendente" : "Serviço feito"} className={field} value={f.sku} onChange={(e) => { const k = pkgs.data?.find((x) => x.sku === e.target.value); setF({ ...f, sku: e.target.value, service: k?.name ?? "", price: suggestedInvoiceAmount(k?.price_label ?? "") }); }}>
          <option value="">Escolha o serviço…</option>
          {pkgs.data?.filter((x) => x.sku).map((x) => <option key={x.id} value={x.sku!}>{x.sku} — {x.name} · {x.price_label}</option>)}
        </select>
        <input type="date" aria-label={status === "pending" ? "Data prevista" : "Data do serviço"} required className={field} value={f.service_date} onChange={(e) => setF({ ...f, service_date: e.target.value })} />
        <input placeholder="Preço €" inputMode="decimal" className={field} value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} />
        <textarea aria-label="Notas" placeholder="Notas (pode usar várias linhas)" rows={4} className={`${field} h-auto py-2 sm:col-span-2`} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
        <label className="text-xs text-muted-foreground sm:col-span-2">Fotos (opcional){files.length ? ` · ${files.length} escolhida(s)` : ""}
          <input aria-label="Fotos do serviço" type="file" accept="image/*" multiple className="mt-1 block w-full text-sm text-foreground" onChange={(e) => setFiles(Array.from(e.target.files ?? []))} key={records.data?.length ?? 0} />
        </label>
        <button disabled={add.isPending} className={`${btn} sm:col-span-2`}>{status === "pending" ? "Guardar serviço pendente" : "Registar serviço"}</button>
      </form>
      </details>
      {complete.isError && <p role="alert" className="mt-2 text-sm text-destructive">{complete.error.message}</p>}
      {records.isError && <p role="alert" className="mt-2 text-sm text-destructive">Não foi possível carregar os serviços. <button onClick={() => records.refetch()} className="text-brand">Tentar novamente</button></p>}
      {records.isLoading && <p className="mt-4 text-sm text-muted-foreground">A carregar serviços…</p>}
      {add.isError && <p role="alert" className="mt-2 text-sm text-destructive">{add.error.message}</p>}
      {addPhotos.isError && <p role="alert" className="mt-2 text-sm text-destructive">{addPhotos.error.message}</p>}
      {edit.isError && <p role="alert" className="mt-2 text-sm text-destructive">{edit.error.message}</p>}
      <div className="mt-4 space-y-2">
        {records.data?.length === 0 && <p className="text-sm text-muted-foreground">{status === "pending" ? "Sem serviços pendentes para este cliente." : "Sem serviços realizados."}</p>}
        {records.data?.map((r) => (
          <div key={r.id} className="rounded-md border border-border p-3 grid grid-cols-[minmax(0,1fr)_auto] gap-2">
            <div className="min-w-0">
              <div className="text-sm font-medium text-foreground">{r.sku && <span className="font-mono text-xs text-muted-foreground mr-2">{r.sku}</span>}{r.service}</div>
              <div className="text-xs text-muted-foreground">{new Date(r.service_date).toLocaleDateString("pt-PT")} · {r.car}{r.plate ? ` · ${r.plate}` : ""}{r.price != null ? ` · ${Number(r.price).toFixed(2)} €` : ""}</div>
              {editingId === r.id ? (
                <div className="mt-3 space-y-2">
                  <label className="block text-xs text-muted-foreground">Notas do serviço
                    <textarea autoFocus aria-label={`Notas do serviço ${r.service}`} placeholder="Adicione comentários (pode usar várias linhas)" rows={5} className={`${field} mt-1 h-auto py-2`} value={editNotes} onChange={(e) => setEditNotes(e.target.value)} />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <button disabled={edit.isPending} onClick={() => edit.mutate(r.id)} className={btn}>{edit.isPending ? "A guardar…" : "Guardar notas"}</button>
                    <button disabled={edit.isPending} onClick={() => { setEditingId(null); setEditNotes(""); }} className="h-10 px-4 rounded-md border border-border text-sm text-muted-foreground hover:text-foreground">Cancelar</button>
                  </div>
                </div>
              ) : (
                <>
                  {r.notes && <div className="whitespace-pre-line text-xs text-muted-foreground mt-1">{r.notes}</div>}
                  <RecordPhotos paths={r.photos} />
                  <label className="mt-2 inline-block cursor-pointer text-xs font-semibold text-brand">+ Adicionar fotos
                    <input aria-label="Adicionar fotos ao serviço" type="file" accept="image/*" multiple className="sr-only" disabled={addPhotos.isPending}
                      onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ""; if (fs.length) addPhotos.mutate({ rid: r.id, existing: r.photos, files: fs }); }} />
                  </label>
                </>
              )}
            </div>
            <div className="flex flex-col items-end gap-3">
              {status === "pending" && <button disabled={complete.isPending || editingId === r.id} onClick={() => { if (confirm("Marcar este serviço como concluído hoje? Será movido para Serviços realizados.")) complete.mutate(r.id); }} className="text-xs font-semibold text-brand disabled:opacity-40">Marcar concluído</button>}
              {editingId !== r.id && <button aria-label={`Editar notas de ${r.service}`} onClick={() => { setEditingId(r.id); setEditNotes(r.notes ?? ""); }} className="text-xs font-semibold text-brand hover:text-foreground">Editar</button>}
              <button disabled={editingId === r.id} onClick={() => { if (confirm("Apagar este registo?")) del.mutate({ id: r.id, photos: r.photos }); }} className="text-xs text-muted-foreground hover:text-foreground disabled:opacity-40">Apagar</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
