import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { uploadPhotos, useSignedPhotos } from "@/components/RecordPhotos";

const field = "h-10 rounded-md border border-border bg-background px-3 text-sm text-foreground w-full";

export function GalleryAdmin() {
  const qc = useQueryClient();
  const [link, setLink] = useState("");
  const list = useQuery({
    queryKey: ["gallery"],
    queryFn: async () => (await supabase.from("gallery_photos").select("id,path,link").order("sort_order").order("created_at", { ascending: false })).data ?? [],
  });
  const urls = useSignedPhotos("gallery", list.data?.map((p) => p.path) ?? []);
  const refresh = () => { qc.invalidateQueries({ queryKey: ["gallery"] }); qc.invalidateQueries({ queryKey: ["gallery-public"] }); };
  const add = useMutation({
    mutationFn: async (files: File[]) => {
      const paths = await uploadPhotos("gallery", "instagram", files);
      const { error } = await supabase.from("gallery_photos").insert(paths.map((path) => ({ path, link: link.trim() || null })));
      if (error) throw new Error("Não foi possível guardar a foto.");
    },
    onSuccess: () => { setLink(""); refresh(); },
  });
  const del = useMutation({
    mutationFn: async (p: { id: string; path: string }) => {
      const { error } = await supabase.from("gallery_photos").delete().eq("id", p.id);
      if (error) throw new Error("Não foi possível apagar a foto.");
      await supabase.storage.from("gallery").remove([p.path]);
    },
    onSuccess: refresh,
  });
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Estas fotos aparecem em carrossel na página principal. Guarde a foto do Instagram no telemóvel ou computador e carregue-a aqui.</p>
      <div className="rounded-lg border border-border p-4 space-y-2">
        <input aria-label="Link da publicação" placeholder="Link da publicação no Instagram (opcional)" className={field} value={link} onChange={(e) => setLink(e.target.value)} />
        <label className="block text-xs text-muted-foreground">Fotos
          <input aria-label="Carregar fotos da galeria" type="file" accept="image/*" multiple disabled={add.isPending} className="mt-1 block w-full text-sm text-foreground"
            onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ""; if (files.length) add.mutate(files); }} />
        </label>
        {add.isPending && <p className="text-sm text-muted-foreground">A carregar…</p>}
        {(add.isError || del.isError) && <p role="alert" className="text-sm text-destructive">{(add.error ?? del.error)?.message}</p>}
      </div>
      {list.data?.length === 0 && <p className="text-sm text-muted-foreground">Ainda não há fotos; o carrossel só aparece no site depois de carregar a primeira.</p>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {list.data?.map((p) => (
          <div key={p.id} className="rounded-lg border border-border p-2">
            <div className="aspect-square overflow-hidden rounded-md bg-surface/40">
              {urls.data?.[p.path] && <img src={urls.data[p.path]} alt="Foto da galeria" loading="lazy" className="size-full object-cover" />}
            </div>
            <button onClick={() => { if (confirm("Apagar esta foto?")) del.mutate(p); }} className="mt-2 text-xs text-muted-foreground hover:text-foreground">Apagar</button>
          </div>
        ))}
      </div>
    </div>
  );
}
