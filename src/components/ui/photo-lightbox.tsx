"use client";
import { AnimatePresence, motion } from "motion/react";
import Image, { getImageProps } from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./icon";
import { useMorph, useOverlay } from "./morph";

/** Our own files go through the image optimizer; an absolute URL from external storage is shown as it is. */
const isLocal = (src: string) => src.startsWith("/media/") || src.startsWith("/uploads/");

/** `<img>` attributes for a picture that is about `sizes` wide on screen (a 1600 px upload is not sent to a thumbnail). */
function sized(src: string, sizes: string) {
  if (!isLocal(src)) return { src };
  const p = getImageProps({ src, alt: "", width: 1600, height: 1600, sizes }).props;
  return { src: p.src, srcSet: p.srcSet, sizes: p.sizes };
}

export type OpenPhoto = {
  src: string;
  /** width / height of the picture */
  ratio: number;
  /** the small picture it grows out of and goes back to */
  from: HTMLElement | null;
  /** what the small picture already shows: painted under the big one until that has loaded */
  thumb?: string;
};

/**
 * One photo over the whole screen. It grows out of the thumbnail that was tapped (`useMorph`, FLIP on
 * transform only) and returns to it on close: tap anywhere, the round button or Escape.
 * `label` names the picture for screen readers, `closeLabel` the close button.
 */
export function PhotoLightbox({ photo, onClose, label, closeLabel }: { photo: OpenPhoto | null; onClose: () => void; label: string; closeLabel: string }) {
  const [leaving, setLeaving] = useState(false);
  const { target, back } = useMorph<HTMLDivElement>(!!photo, photo?.from ?? null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  // focus goes to the close button while the picture is open and back to the thumbnail afterwards
  // (by then useMorph has made the thumbnail visible again)
  useEffect(() => {
    if (photo) {
      opener.current = photo.from;
      closeButton.current?.focus({ preventScroll: true });
    } else if (opener.current) {
      if (opener.current.isConnected) opener.current.focus({ preventScroll: true });
      opener.current = null;
    }
  }, [photo]);
  const close = useCallback(async () => {
    setLeaving(true);
    await back();
    onClose();
    setLeaving(false);
  }, [back, onClose]);
  useOverlay(!!photo, close);

  if (typeof document === "undefined") return null;
  return createPortal(
    <AnimatePresence>
      {photo && (
        <div className="fixed inset-0 z-[100] grid place-items-center" role="dialog" aria-modal="true" aria-label={label} data-lenis-prevent>
          <motion.button type="button" tabIndex={-1} aria-label={closeLabel} className="absolute inset-0 cursor-zoom-out bg-ink/92" initial={{ opacity: 0 }} animate={{ opacity: leaving ? 0 : 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} onClick={close} />
          <div
            ref={target}
            onClick={close}
            className="relative cursor-zoom-out overflow-hidden rounded-2xl bg-cover bg-center shadow-[0_30px_80px_-20px_rgb(0_0_0/0.9)] will-change-transform"
            style={{ aspectRatio: String(photo.ratio), width: `min(94vw, ${(84 * photo.ratio).toFixed(1)}svh)`, backgroundImage: photo.thumb ? `url("${photo.thumb}")` : undefined }}
          >
            {isLocal(photo.src) ? (
              <Image src={photo.src} alt={label} fill sizes="94vw" className="object-cover" draggable={false} loading="eager" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photo.src} alt={label} className="absolute inset-0 size-full object-cover" draggable={false} />
            )}
          </div>
          <motion.button ref={closeButton} type="button" onClick={close} aria-label={closeLabel} className="absolute right-4 top-[calc(env(safe-area-inset-top,0px)+0.75rem)] grid size-11 place-items-center rounded-full bg-paper text-ink" initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: leaving ? 0 : 1, scale: 1 }} exit={{ opacity: 0 }}>
            <Icon name="x" size={20} />
          </motion.button>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/**
 * A small picture with rounded corners that fills the screen when tapped. It keeps the photo's own
 * proportions (the height is given by `className`, e.g. "h-32") and removes itself when the file
 * cannot be loaded, so a missing upload never leaves a broken image behind.
 */
export function PhotoThumb({ src, label, openLabel, closeLabel, className = "h-32", sizes = "240px" }: { src: string; /** names the picture once it is open */ label: string; openLabel: string; closeLabel: string; className?: string; sizes?: string }) {
  const [open, setOpen] = useState<OpenPhoto | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const img = useRef<HTMLImageElement>(null);
  // an image that failed before React attached its handlers never fires onError again
  useEffect(() => {
    const el = img.current;
    if (el && el.complete && el.naturalWidth === 0) setFailed(src);
  }, [src]);
  const shut = useCallback(() => setOpen(null), []);

  if (failed === src) return null;
  return (
    <>
      <button
        type="button"
        aria-label={openLabel}
        onClick={(e) => {
          const el = img.current;
          const ratio = el && el.naturalWidth && el.naturalHeight ? el.naturalWidth / el.naturalHeight : 4 / 3;
          setOpen({ src, ratio, from: e.currentTarget, thumb: el?.currentSrc || undefined });
        }}
        className={`relative block w-fit max-w-full cursor-zoom-in overflow-hidden rounded-2xl bg-fg/10 shadow-[3px_6px_16px_-8px_rgb(0_0_0/0.55)] transition-transform duration-300 ease-[var(--ease-expo)] active:scale-[0.97] ${className}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img ref={img} {...sized(src, sizes)} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setFailed(src)} className="block h-full w-auto min-w-20 max-w-full object-cover" />
        <span aria-hidden="true" className="absolute bottom-1.5 right-1.5 grid size-7 place-items-center rounded-full bg-ink/65 text-paper">
          <Icon name="expand" size={14} strokeWidth={2.2} />
        </span>
      </button>
      <PhotoLightbox photo={open} onClose={shut} label={label} closeLabel={closeLabel} />
    </>
  );
}
