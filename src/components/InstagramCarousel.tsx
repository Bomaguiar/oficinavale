import { useQuery } from "@tanstack/react-query";
import { Instagram } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { getGalleryPhotos } from "@/lib/gallery.functions";
import { instagramPhotos } from "@/lib/instagram-photos";
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious } from "@/components/ui/carousel";

const INSTAGRAM_URL = "https://www.instagram.com/oficinavale";

/** Original public Instagram photos, plus photos the owner uploads in the admin page. */
export function InstagramCarousel() {
  const load = useServerFn(getGalleryPhotos);
  const photos = useQuery({ queryKey: ["gallery-public"], queryFn: () => load(), staleTime: 50 * 60 * 1000 });
  const galleryPhotos = [...(photos.data ?? []), ...instagramPhotos];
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
        <Carousel opts={{ align: "start", loop: galleryPhotos.length > 4 }} aria-label="Fotos do Instagram">
          <CarouselContent>
            {galleryPhotos.map((p) => (
              <CarouselItem key={p.id} className="basis-[78%] sm:basis-1/3 lg:basis-1/4">
                <a href={p.link || INSTAGRAM_URL} target="_blank" rel="noreferrer" className="block aspect-square overflow-hidden rounded-2xl border border-border bg-surface">
                  <img src={p.url} alt="Trabalho da Oficina Vale no Instagram" loading="lazy" className="size-full object-cover transition-transform duration-500 hover:scale-105" />
                </a>
              </CarouselItem>
            ))}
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
