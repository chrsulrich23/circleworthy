import { useEffect, useState } from "react";

export type GalleryPhoto = {
  id: string;
  photoUrl: string;
  caption?: string | null;
  kind?: "work" | "before" | "after" | string;
};

export function PhotoGrid({ photos, title }: { photos: GalleryPhoto[]; title?: string }) {
  const [open, setOpen] = useState<GalleryPhoto | null>(null);
  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  if (photos.length === 0) return null;
  return (
    <section className="stack" data-testid="photo-gallery">
      {title && <h2>{title}</h2>}
      <div className="gallery">
        {photos.map((photo) => (
          <button key={photo.id} type="button" onClick={() => setOpen(photo)} aria-label={photo.caption || "Enlarge photo"}>
            <img src={photo.photoUrl} alt={photo.caption || "Work photo"} />
            {photo.kind && photo.kind !== "work" && <span className="pill pill-neutral gallery-tag">{photo.kind === "before" ? "Before" : "After"}</span>}
          </button>
        ))}
      </div>
      {open && (
        <div className="lightbox" role="dialog" aria-label="Photo" onClick={() => setOpen(null)}>
          <figure onClick={(event) => event.stopPropagation()}>
            <img src={open.photoUrl} alt={open.caption || "Work photo"} />
            {open.caption && <figcaption>{open.caption}</figcaption>}
            <button className="btn btn-ghost" type="button" onClick={() => setOpen(null)}>Close</button>
          </figure>
        </div>
      )}
    </section>
  );
}
