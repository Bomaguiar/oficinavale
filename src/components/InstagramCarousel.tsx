import { useQuery } from "@tanstack/react-query";
import { Instagram } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useSignedPhotos } from "@/components/RecordPhotos";
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious } from "@/components/ui/carousel";

const INSTAGRAM_URL = "https://www.instagram.com/oficinavale";

/** Photos the owner uploads in the admin page; hidden until there is at least one. */
export function InstagramCarousel() {
  const photos = useQuery({
    queryKey: ["gallery"],
    queryFn: async () => (await supabase.from("gallery_photos").select("id,path,link").order("sort_order").order("created_at", { ascending: false })).data ?? [],
  });
  const urls = useSignedPhotos("gallery", photos.data?.map((p) => p.path) ?? []);
  if (!photos.data?.length || !urls.data) return null;
  return (
    <section id="instagram" className="px-4 sm:px-6 py-24 border-t border-border">
      <div className="mx-auto max-w-6xl">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-4 mb-10">
          <div className="min-w-0">
            <p className="text-brand text-sm font-medium uppercase tracking-wider">Instagram</p>
            <h2 className="font-display text-4xl sm:text-5xl font-bold mt-2">O nosso trabalho.</h2>
          </div>
          <a href={INSTAGRAM_URL} target="_blank" rel="noreferrer" className="shrink-0 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
            <Instagram className="h-4 w-4" /> @oficinavale
          </a>
        </div>
        <Carousel opts={{ align: "start", loop: photos.data.length > 4 }} aria-label="Fotos do Instagram">
          <CarouselContent>
            {photos.data.map((p) => {
              const url = urls.data[p.path];
              if (!url) return null;
              return (
                <CarouselItem key={p.id} className="basis-[78%] sm:basis-1/3 lg:basis-1/4">
                  <a href={p.link || INSTAGRAM_URL} target="_blank" rel="noreferrer" className="block aspect-square overflow-hidden rounded-2xl border border-border bg-surface">
                    <img src={url} alt="Trabalho da Oficina Vale no Instagram" loading="lazy" className="size-full object-cover transition-transform duration-500 hover:scale-105" />
                  </a>
                </CarouselItem>
              );
            })}
          </CarouselContent>
          <div className="mt-6 flex justify-end gap-2">
            <CarouselPrevious aria-label="Foto anterior" className="static translate-x-0 translate-y-0 h-10 w-10" />
            <CarouselNext aria-label="Foto seguinte" className="static translate-x-0 translate-y-0 h-10 w-10" />
          </div>
        </Carousel>
      </div>
    </section>
  );
}
