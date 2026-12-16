import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { normalizeVehicle } from "@/lib/customer-vehicles";

export function useCustomerVehicles(customerId: string) {
  return useQuery({
    queryKey: ["customer-vehicles", customerId],
    queryFn: async () => {
      const { data, error } = await supabase.from("customer_vehicles").select("id,name,plate").eq("customer_id", customerId).order("created_at", { ascending: false }).order("id");
      if (error) throw new Error("Não foi possível carregar os carros.");
      return data;
    },
  });
}

const input = "h-10 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground";

export function CustomerVehicles({ customerId, title = "Carros do cliente" }: { customerId: string; title?: string }) {
  const qc = useQueryClient();
  const cars = useCustomerVehicles(customerId);
  const [form, setForm] = useState({ name: "", plate: "" });
  const [editing, setEditing] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: async () => {
      const values = normalizeVehicle(form.name, form.plate);
      const result = editing
        ? await supabase.from("customer_vehicles").update(values).eq("id", editing).eq("customer_id", customerId)
        : await supabase.from("customer_vehicles").insert({ ...values, customer_id: customerId });
      if (result.error) throw new Error(result.error.code === "23505" ? "Este carro já está guardado para o cliente." : "Não foi possível guardar o carro.");
    },
    onSuccess: () => { setForm({ name: "", plate: "" }); setEditing(null); qc.invalidateQueries({ queryKey: ["customer-vehicles", customerId] }); },
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("customer_vehicles").delete().eq("id", id).eq("customer_id", customerId);
      if (error) throw new Error("Não foi possível remover o carro.");
    },
    onSuccess: (_, id) => {
      if (id === editing) { setEditing(null); setForm({ name: "", plate: "" }); }
      qc.invalidateQueries({ queryKey: ["customer-vehicles", customerId] });
    },
  });
  return (
    <section className="mt-6 rounded-lg border border-border p-4 space-y-3" aria-label={title}>
      <h2 className="text-xl font-semibold text-foreground">{title}</h2>
      <p className="text-xs text-muted-foreground">Guarde os carros para reutilizar os dados nas próximas visitas.</p>
      {cars.isLoading && <p className="text-sm text-muted-foreground">A carregar carros…</p>}
      {cars.isError && <p className="text-sm text-destructive">{cars.error.message}</p>}
      {cars.data?.length === 0 && <p className="text-sm text-muted-foreground">Ainda não há carros guardados.</p>}
      {cars.data?.map((car) => (
        <div key={car.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-md bg-surface/40 p-3">
          <div className="min-w-0"><p className="text-sm font-semibold text-foreground break-words">{car.name}</p><p className="text-xs text-muted-foreground">{car.plate || "Sem matrícula"}</p></div>
          <div className="flex gap-3">
            <button type="button" aria-label={`Editar carro ${car.name}`} onClick={() => { setEditing(car.id); setForm({ name: car.name, plate: car.plate }); save.reset(); }} className="text-xs text-brand">Editar</button>
            <button type="button" disabled={remove.isPending} aria-label={`Remover carro ${car.name}`} onClick={() => { if (confirm("Remover este carro da lista? O histórico de serviços mantém-se.")) remove.mutate(car.id); }} className="text-xs text-muted-foreground">Remover</button>
          </div>
        </div>
      ))}
      <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="grid gap-2 sm:grid-cols-2">
        <label className="text-xs text-muted-foreground">Carro<input required maxLength={120} aria-label="Nome do carro guardado" placeholder="Marca e modelo (ex.: Renault Clio)" className={input} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
        <label className="text-xs text-muted-foreground">Matrícula (opcional)<input maxLength={30} aria-label="Matrícula do carro guardado" placeholder="12-AB-34" className={input} value={form.plate} onChange={(e) => setForm({ ...form, plate: e.target.value })} /></label>
        <div className="flex gap-3 sm:col-span-2">
          <button disabled={save.isPending} className="h-10 rounded-md bg-brand px-4 text-sm font-semibold text-brand-foreground disabled:opacity-60">{save.isPending ? "A guardar…" : editing ? "Guardar alterações do carro" : "Guardar carro"}</button>
          {editing && <button type="button" onClick={() => { setEditing(null); setForm({ name: "", plate: "" }); }} className="text-sm text-muted-foreground">Cancelar</button>}
        </div>
      </form>
      {save.isError && <p role="alert" className="text-sm text-destructive">{save.error.message}</p>}
      {remove.isError && <p role="alert" className="text-sm text-destructive">{remove.error.message}</p>}
    </section>
  );
}