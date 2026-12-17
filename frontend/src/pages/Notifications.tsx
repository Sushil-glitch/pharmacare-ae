import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, BellOff, CalendarClock, CheckCheck, IndianRupee, Package } from 'lucide-react';
import { useDb } from '@/store/db';
import { useNotifications, usePageLoad } from '@/hooks';
import { Badge, Button, EmptyState, PageHeader, Panel, Skeleton, Tabs } from '@/components/ui';
import { cn } from '@/utils/cn';
import type { AppNotification } from '@/types';

type Tab = 'all' | 'unread' | AppNotification['type'];
const icon = { stock: Package, expiry: CalendarClock, payment: IndianRupee };

export default function Notifications() {
  const loading = usePageLoad();
  const nav = useNavigate();
  const { list, unread, isRead } = useNotifications();
  const markRead = useDb((s) => s.markNotificationsRead);
  const [tab, setTab] = useState<Tab>('unread');
  const rows = useMemo(() => list.filter((n) => (tab === 'all' ? true : tab === 'unread' ? !isRead(n.id) : n.type === tab)), [list, tab, isRead]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Notifications"
        description="Live alerts for stock, expiry and payments. Thresholds are configured in Settings."
        actions={<Button icon={<CheckCheck className="h-3.5 w-3.5" />} disabled={!unread.length} onClick={() => markRead(unread.map((n) => n.id))}>Mark all as read</Button>}
      />
      <Panel>
        <div className="border-b border-line px-3 py-2">
          <Tabs value={tab} onChange={setTab} tabs={[
            { value: 'unread', label: 'Unread', count: unread.length },
            { value: 'all', label: 'All', count: list.length },
            { value: 'stock', label: 'Stock', count: list.filter((n) => n.type === 'stock').length },
            { value: 'expiry', label: 'Expiry', count: list.filter((n) => n.type === 'expiry').length },
            { value: 'payment', label: 'Payments', count: list.filter((n) => n.type === 'payment').length },
          ]} />
        </div>
        {loading ? (
          <div className="space-y-3 p-4">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-9 w-full" />)}</div>
        ) : rows.length === 0 ? (
          <EmptyState icon={<BellOff className="h-5 w-5" />} title="No notifications" description={tab === 'unread' ? "You're all caught up." : 'Nothing matches this filter.'} />
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((n) => {
              const Icon = icon[n.type];
              const read = isRead(n.id);
              return (
                <li key={n.id} className={cn('flex items-start gap-3 px-4 py-3 transition-colors hover:bg-slate-50', !read && 'bg-primary-50/30')}>
                  <span className={cn('mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md', n.severity === 'critical' ? 'bg-red-50 text-red-600' : n.severity === 'warning' ? 'bg-amber-50 text-amber-600' : 'bg-sky-50 text-sky-600')}>
                    {n.severity === 'critical' ? <AlertTriangle className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={cn('truncate text-[13px]', read ? 'text-slate-600' : 'font-medium text-ink')}>{n.title}</span>
                      <Badge tone={n.severity === 'critical' ? 'danger' : n.severity === 'warning' ? 'warning' : 'info'}>{n.severity}</Badge>
                    </div>
                    <div className="mt-0.5 truncate text-xs text-slate-500">{n.message}</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {!read && <Button size="xs" variant="ghost" onClick={() => markRead([n.id])}>Mark read</Button>}
                    <Button size="xs" onClick={() => { markRead([n.id]); nav(n.link); }}>Open</Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}
