import { CheckCircle2, Circle, CircleDashed } from 'lucide-react';
import type { SectionStatus } from '../storage/db';

const STATUS = {
  not_started: { label: 'Not started', Icon: Circle, cls: 'text-muted' },
  in_progress: { label: 'In progress', Icon: CircleDashed, cls: 'text-warn' },
  completed: { label: 'Completed', Icon: CheckCircle2, cls: 'text-correct' },
} as const;

/** Status is always given as icon + text, never colour alone. */
export function StatusBadge({ status }: { status: SectionStatus }) {
  const { label, Icon, cls } = STATUS[status];
  return (
    <span className={`inline-flex items-center gap-1.5 text-sm font-bold ${cls}`}>
      <Icon size={16} aria-hidden="true" />
      {label}
    </span>
  );
}
