"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/i18n";
import { Dots } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { discardReviewPhoto, shrinkPhoto, uploadReviewPhoto } from "./photo";

/** an upload that takes longer than this is given up, so a dead connection never holds the review back */
const UPLOAD_MS = 30_000;

/** `preview` is missing while the photo is being opened, `url` until the upload has finished */
type Picked = { preview: string | null; url: string | null };
type Work = { run: number; job: Promise<string | null> | null; stop: AbortController | null; preview: string | null; url: string | null; kept: boolean };

/**
 * The one picture of the review form: picked → shrunk in the browser → uploaded straight away, so
 * sending the review itself stays quick. A failed upload only leaves a message; the review can
 * always go without the picture.
 *   pick(file)   start with a new file (an earlier picture is taken back)
 *   remove()     take the picture off the form
 *   settled()    the uploaded address, waiting for an upload still on its way (null: no picture)
 *   keep()       a review took the picture: nothing may delete it any more
 */
export function useReviewPhoto() {
  const { d } = useI18n();
  const p = d.reviews.photo;
  const [picked, setPicked] = useState<Picked | null>(null);
  const [error, setError] = useState("");
  const work = useRef<Work>({ run: 0, job: null, stop: null, preview: null, url: null, kept: false });

  const drop = useCallback(() => {
    const w = work.current;
    w.run++; // an upload still on its way now belongs to nobody
    w.stop?.abort();
    if (w.preview) URL.revokeObjectURL(w.preview);
    if (w.url && !w.kept) discardReviewPhoto(w.url);
    w.job = w.stop = w.preview = w.url = null;
  }, []);
  // leaving the page with a picture no review took: do not leave the file behind
  useEffect(() => drop, [drop]);

  const pick = useCallback(
    (file: File) => {
      drop();
      const w = work.current;
      const run = w.run;
      const stop = new AbortController();
      const timer = setTimeout(() => stop.abort(), UPLOAD_MS);
      w.kept = false;
      w.stop = stop;
      setError("");
      setPicked({ preview: null, url: null });
      w.job = (async () => {
        try {
          let small: Blob;
          try {
            small = await shrinkPhoto(file);
          } catch {
            if (w.run === run) {
              setPicked(null);
              setError(p.unreadable);
            }
            return null;
          }
          if (w.run !== run) return null;
          const preview = URL.createObjectURL(small);
          w.preview = preview;
          setPicked({ preview, url: null });
          try {
            const url = await uploadReviewPhoto(small, stop.signal);
            if (w.run !== run) {
              discardReviewPhoto(url);
              return null;
            }
            w.url = url;
            setPicked({ preview, url });
            return url;
          } catch (e) {
            if (w.run === run) {
              URL.revokeObjectURL(preview);
              w.preview = null;
              setPicked(null);
              setError((e as Error).message === "limit" ? p.limit : p.failed);
            }
            return null;
          }
        } finally {
          clearTimeout(timer);
        }
      })();
    },
    [drop, p],
  );

  const remove = useCallback(() => {
    drop();
    setPicked(null);
    setError("");
  }, [drop]);
  const settled = useCallback(() => work.current.job ?? Promise.resolve(null), []);
  const keep = useCallback(() => {
    work.current.kept = true;
  }, []);

  return { picked, error, pick, remove, settled, keep };
}

/**
 * "Add a photo" in the review form: one big tap target that opens the camera or the gallery, then
 * the thumbnail with its state and a button to take it off. Both states are equally tall (unless
 * the hint wraps on a very narrow screen), so the form does not jump when a picture arrives.
 */
export function PhotoField({ photo }: { photo: ReturnType<typeof useReviewPhoto> }) {
  const { d } = useI18n();
  const p = d.reviews.photo;
  const input = useRef<HTMLInputElement>(null);
  const { picked, error } = photo;

  return (
    <div className="grid gap-1.5">
      <input
        ref={input}
        type="file"
        accept="image/*"
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ""; // the same file can be picked again after a failed upload
          if (file) photo.pick(file);
        }}
      />
      {picked ? (
        <div className="flex min-h-[4.5rem] items-center gap-3 rounded-[var(--r-sm)] bg-fg/6 pr-1.5">
          <span className="relative size-[4.5rem] shrink-0 overflow-hidden rounded-[var(--r-sm)] bg-fg/10">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {picked.preview && <img src={picked.preview} alt="" className="size-full object-cover" draggable={false} />}
            {!picked.url && (
              <span className="absolute inset-0 grid place-items-center bg-ink/45 text-paper">
                <Dots />
              </span>
            )}
          </span>
          <span role="status" className="flex min-w-0 flex-1 items-center gap-1.5 font-semibold leading-tight">
            {picked.url && <Icon name="check" size={18} strokeWidth={2.4} className="shrink-0 text-ok" />}
            {picked.url ? p.ready : p.busy}
          </span>
          <button type="button" onClick={photo.remove} aria-label={p.remove} className="grid size-11 shrink-0 place-items-center rounded-full text-muted transition-transform duration-200 hover:text-fg active:scale-90">
            <Icon name="x" size={20} />
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => input.current?.click()} className="flex min-h-[4.5rem] w-full items-center gap-3 rounded-[var(--r-sm)] border-[1.5px] border-dashed border-line px-3 py-2 text-left transition-transform duration-200 hover:bg-fg/5 active:scale-[0.985]">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-fg/8">
            <Icon name="camera" size={22} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold leading-tight">{p.add}</span>
            <span className="mt-0.5 block text-sm leading-snug text-muted">{p.hint}</span>
          </span>
        </button>
      )}
      {error && (
        <p role="alert" className="text-sm font-semibold text-accent">
          {error}
        </p>
      )}
    </div>
  );
}
