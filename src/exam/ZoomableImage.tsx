import { useRef } from 'react';
import { X, ZoomIn } from 'lucide-react';

/** A chart, map or diagram on a light background (even in dark mode), with a zoom view. */
export function ZoomableImage({ src, alt, className = '' }: { src: string; alt: string; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <figure className={className}>
      <button type="button" onClick={() => ref.current?.showModal()} aria-label={`Zoom: ${alt}`}
        className="group relative block max-w-full cursor-zoom-in rounded-lg">
        <img src={src} alt={alt} className="figure-light max-h-[28rem] w-auto max-w-full" />
        <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-md bg-surface/90 px-2 py-1 font-sans text-xs font-bold text-text shadow">
          <ZoomIn size={14} aria-hidden="true" /> Zoom
        </span>
      </button>
      <dialog ref={ref} aria-label={alt} onClick={(e) => e.target === ref.current && ref.current.close()}
        className="m-auto max-h-[95vh] max-w-[95vw] overflow-auto rounded-xl bg-white p-3 backdrop:bg-black/70">
        <button type="button" onClick={() => ref.current?.close()} autoFocus aria-label="Close zoom"
          className="sticky left-full top-0 grid size-9 place-items-center rounded-full bg-[#172033] text-white">
          <X size={18} aria-hidden="true" />
        </button>
        <img src={src} alt={alt} className="h-auto w-[min(1400px,90vw)] max-w-none" />
      </dialog>
    </figure>
  );
}
