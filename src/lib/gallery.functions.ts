import { createServerFn } from "@tanstack/react-start";

export type GalleryPhoto = { id: string; link: string | null; url: string };

/** Home page carousel: temporary view links for the photos listed in the gallery, and nothing else in storage. */
export const getGalleryPhotos = createServerFn({ method: "GET" }).handler(async (): Promise<GalleryPhoto[]> => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: rows } = await supabaseAdmin
    .from("gallery_photos")
    .select("id,path,link")
    .order("sort_order")
    .order("created_at", { ascending: false })
    .limit(60);
  if (!rows?.length) return [];
  const { data: signed, error } = await supabaseAdmin.storage.from("gallery").createSignedUrls(rows.map((r) => r.path), 3600);
  if (error || !signed) return [];
  // Links go to the browser, so they use the public backend address, not the server-side one.
  const serverUrl = (process.env["SUPABASE_URL"] ?? "").replace(/\/+$/, "");
  const publicUrl = ((import.meta.env["VITE_SUPABASE_URL"] as string | undefined) ?? serverUrl).replace(/\/+$/, "");
  const byPath = new Map<string, string>();
  for (const s of signed) {
    if (!s.path || !s.signedUrl) continue;
    byPath.set(s.path, serverUrl && s.signedUrl.startsWith(serverUrl) ? publicUrl + s.signedUrl.slice(serverUrl.length) : s.signedUrl);
  }
  return rows.flatMap((r) => {
    const url = byPath.get(r.path);
    return url ? [{ id: r.id, link: r.link, url }] : [];
  });
});
