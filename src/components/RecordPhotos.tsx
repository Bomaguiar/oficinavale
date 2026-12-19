import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { resizeImage } from "@/lib/resize-image";

export type PhotoBucket = "service-photos" | "gallery";

/** Uploads photos (shrunk first) and returns their storage paths. */
export async function uploadPhotos(bucket: PhotoBucket, folder: string, files: File[]): Promise<string[]> {
  const paths: string[] = [];
  for (const file of files) {
    const blob = await resizeImage(file);
    const ext = blob === file ? (file.name.split(".").pop() ?? "jpg").toLowerCase() : "jpg";
    const path = `${folder}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage.from(bucket).upload(path, blob, { contentType: blob.type || file.type || "image/jpeg" });
    if (error) throw new Error("Não foi possível carregar a foto.");
    paths.push(path);
  }
  return paths;
}

/** Temporary view links for stored photos, keyed by path. */
export function useSignedPhotos(bucket: PhotoBucket, paths: string[]) {
  return useQuery({
    queryKey: ["signed-photos", bucket, paths],
    enabled: paths.length > 0,
    staleTime: 50 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from(bucket).createSignedUrls(paths, 3600);
      if (error) throw error;
      const map: Record<string, string> = {};
      for (const d of data) if (d.path && d.signedUrl) map[d.path] = d.signedUrl;
      return map;
    },
  });
}

export function RecordPhotos({ paths }: { paths: string[] }) {
  const urls = useSignedPhotos("service-photos", paths);
  if (!paths.length) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {paths.map((p) => {
        const url = urls.data?.[p];
        return url ? (
          <a key={p} href={url} target="_blank" rel="noreferrer" className="block h-20 w-20 overflow-hidden rounded-md border border-border">
            <img src={url} alt="Foto do serviço" loading="lazy" className="size-full object-cover" />
          </a>
        ) : (
          <div key={p} className="h-20 w-20 rounded-md border border-border bg-surface/40" />
        );
      })}
    </div>
  );
}
