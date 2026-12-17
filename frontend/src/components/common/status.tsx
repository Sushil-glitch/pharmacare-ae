import { Badge, type Tone } from '@/components/ui';
import type { PaymentStatus, PrescriptionStatus, Role, SaleStatus, Schedule, BatchStatus } from '@/types';
import { expiryBand } from '@/utils/pharmacy';
import { daysUntil } from '@/utils/date';
import { titleCase } from '@/utils/format';

const map = <K extends string>(m: Record<K, Tone>) => (k: K) => <Badge tone={m[k]} dot>{titleCase(k)}</Badge>;

export const PaymentBadge = map<PaymentStatus>({ paid: 'success', partial: 'warning', unpaid: 'danger' });
export const SaleStatusBadge = map<SaleStatus>({ paid: 'success', credit: 'warning', partially_returned: 'info', returned: 'neutral' });
export const RxStatusBadge = map<PrescriptionStatus>({ pending: 'warning', verified: 'success', rejected: 'danger' });
export const BatchStatusBadge = map<BatchStatus>({ active: 'success', quarantined: 'warning', returned: 'neutral', written_off: 'danger' });
export const ReturnStatusBadge = map<'pending' | 'approved' | 'rejected'>({ pending: 'warning', approved: 'success', rejected: 'danger' });

export const RoleBadge = ({ role }: { role: Role }) => <Badge tone={role === 'admin' ? 'violet' : role === 'pharmacist' ? 'primary' : 'info'}>{titleCase(role)}</Badge>;

export const ScheduleBadge = ({ s }: { s: Schedule }) =>
  s === 'OTC' ? <Badge tone="neutral">OTC</Badge> : <Badge tone={s === 'X' || s === 'H1' ? 'danger' : 'warning'}>Rx · {s}</Badge>;

export function ExpiryBadge({ date }: { date: string }) {
  const b = expiryBand(date);
  const d = daysUntil(date);
  if (b === 'expired') return <Badge tone="danger" dot>Expired</Badge>;
  if (b === 'ok') return <Badge tone="neutral">{new Date(date).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}</Badge>;
  return <Badge tone={b === 'd30' ? 'danger' : b === 'd60' ? 'warning' : 'info'} dot>{d}d left</Badge>;
}
