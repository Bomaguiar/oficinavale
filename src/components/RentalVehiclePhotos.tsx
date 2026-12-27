import { useState } from "react";
import { ChevronLeft, ChevronRight, Expand } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

type Photo = { src: string; alt: string };

export function RentalVehiclePhotos({ label, photos }: { label: string; photos: Photo[] }) {
  const [index, setIndex] = useState<number | null>(null);
  const photo = index === null ? undefined : photos[index];
  if (!photos.length) return null;

  function move(direction: number) {
    setIndex((current) => current === null ? null : (current + direction + photos.length) % photos.length);
  }

  return (
    <div className="px-4 pb-4">
      <div className={`grid gap-2 ${photos.length > 1 ? "grid-cols-3" : "grid-cols-1"}`}>
        {photos.map((item, position) => (
          <button
            key={item.src}
            type="button"
            aria-label={`Ver fotografia ${position + 1} de ${label}`}
            onClick={() => setIndex(position)}
            className="relative overflow-hidden rounded-md border border-border bg-background focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
          >
            <img src={item.src} alt={item.alt} loading="lazy" className="aspect-[4/3] w-full object-contain" />
            <span className="absolute bottom-2 right-2 rounded-md bg-background/90 p-1.5 text-foreground"><Expand className="h-4 w-4" /></span>
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Toque numa fotografia para ver a imagem completa.</p>
      <Dialog open={photo !== undefined} onOpenChange={(open) => { if (!open) setIndex(null); }}>
        <DialogContent
          className="w-[calc(100%-1rem)] max-w-5xl max-h-[95dvh] gap-3 rounded-lg p-3 pt-12 sm:p-6 sm:pt-12"
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft") { event.preventDefault(); move(-1); }
            if (event.key === "ArrowRight") { event.preventDefault(); move(1); }
          }}
        >
          <DialogTitle>Fotografias — {label}</DialogTitle>
          <DialogDescription className="sr-only">Imagem completa da viatura. Use as setas para mudar de fotografia.</DialogDescription>
          {photo && <img src={photo.src} alt={photo.alt} className="h-[60dvh] w-full object-contain sm:h-[70dvh]" />}
          <div className="flex items-center justify-between gap-3">
            <button type="button" aria-label="Fotografia anterior" disabled={photos.length < 2} onClick={() => move(-1)} className="rounded-md border border-border p-3 disabled:opacity-30"><ChevronLeft className="h-5 w-5" /></button>
            <p className="text-sm text-muted-foreground">{index === null ? 0 : index + 1} / {photos.length}</p>
            <button type="button" aria-label="Fotografia seguinte" disabled={photos.length < 2} onClick={() => move(1)} className="rounded-md border border-border p-3 disabled:opacity-30"><ChevronRight className="h-5 w-5" /></button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}