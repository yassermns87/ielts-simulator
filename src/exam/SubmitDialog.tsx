import { useEffect, useRef } from 'react';

interface Props {
  open: boolean;
  unanswered: number[];
  flagged: number[];
  /** "question" (default) or "task". */
  unansweredLabel?: string;
  /** Extra warning, e.g. answers under the minimum length. */
  note?: string;
  onCancel: () => void;
  onConfirm: () => void;
}

/** Native modal dialog: traps focus, closes with Escape, announced by screen readers. */
export function SubmitDialog({ open, unanswered, flagged, unansweredLabel = 'question', note, onCancel, onConfirm }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const label = unansweredLabel;
  return (
    <dialog ref={ref} onCancel={(e) => { e.preventDefault(); onCancel(); }} aria-labelledby="submit-title"
      className="m-auto max-w-md rounded-xl border border-border bg-surface p-6 text-text backdrop:bg-black/50">
      <h2 id="submit-title" className="text-lg font-bold">Submit your answers?</h2>
      {unanswered.length > 0 ? (
        <p className="mt-2">
          You have <strong>{unanswered.length} unanswered {label}{unanswered.length > 1 ? 's' : ''}</strong>: {unanswered.join(', ')}.
        </p>
      ) : (
        <p className="mt-2">You have answered every {label}.</p>
      )}
      {note && <p className="mt-2 text-warn">{note}</p>}
      {flagged.length > 0 && <p className="mt-1 text-sm text-muted">Marked for review: {flagged.join(', ')}.</p>}
      <p className="mt-2 text-sm text-muted">You cannot change your answers after submitting.</p>
      <div className="mt-6 flex justify-end gap-2">
        <button type="button" onClick={onCancel} autoFocus className="rounded-lg border border-border px-4 py-2 font-bold">Go back</button>
        <button type="button" onClick={onConfirm} className="rounded-lg bg-accent px-4 py-2 font-bold text-on-accent">Submit</button>
      </div>
    </dialog>
  );
}
