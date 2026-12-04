import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  XCircle,
} from 'lucide-react';
import type { AgentStatus } from '../types/agent';

interface StatusBadgeProps {
  status: AgentStatus;
}

const STATUS_CONFIG: Record<
  AgentStatus,
  { label: string; classes: string; Icon: typeof CheckCircle2; spin?: boolean }
> = {
  completed: {
    label: 'Completed',
    classes: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    Icon: CheckCircle2,
  },
  pending_approval: {
    label: 'Approval Checkpoint',
    classes: 'bg-amber-50 text-amber-800 border-amber-300',
    Icon: Clock,
  },
  rejected: {
    label: 'Rejected',
    classes: 'bg-rose-50 text-rose-800 border-rose-200',
    Icon: XCircle,
  },
  failed: {
    label: 'Failed',
    classes: 'bg-rose-50 text-rose-800 border-rose-200',
    Icon: AlertTriangle,
  },
  running: {
    label: 'Running',
    classes: 'bg-[#FAF8F5] text-[#5C5248] border-[#E8E1D9]',
    Icon: Loader2,
    spin: true,
  },
};

export function StatusBadge({ status }: StatusBadgeProps) {
  const { label, classes, Icon, spin } =
    STATUS_CONFIG[status] ?? STATUS_CONFIG.running;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold tracking-wide ${classes}`}
    >
      <Icon className={`h-3.5 w-3.5 ${spin ? 'animate-spin' : ''}`} />
      {label}
    </span>
  );
}
