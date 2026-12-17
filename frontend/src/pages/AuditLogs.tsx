import { useMemo, useState } from 'react';
import { Download, History } from 'lucide-react';
import type { AuditLog } from '@/types';
import { useDb } from '@/store/db';
import { usePageLoad } from '@/hooks';
import { Badge, Button, DataTable, PageHeader, Panel, SearchInput, Select, Toolbar, type Column, type Tone } from '@/components/ui';
import { DateRange, rangePreset, type Range } from '@/components/common/DateRange';
import { localDay } from '@/features/reports/metrics';
import { fmtDateTime, titleCase } from '@/utils/format';
import { inRange } from '@/utils/date';
import { downloadCSV } from '@/utils/csv';

const tone: Record<AuditLog['action'], Tone> = { create: 'success', update: 'info', delete: 'danger', sale: 'primary', return: 'warning', approve: 'success', reject: 'danger', verify: 'success', adjust: 'warning', login: 'neutral', logout: 'neutral', payment: 'violet', settings: 'info' };

export default function AuditLogs() {
  const loading = usePageLoad();
  const logs = useDb((s) => s.auditLogs);
  const [q, setQ] = useState('');
  const [action, setAction] = useState('');
  const [entity, setEntity] = useState('');
  const [user, setUser] = useState('');
  const [range, setRange] = useState<Range>(rangePreset('30d'));
  const entities = useMemo(() => Array.from(new Set(logs.map((l) => l.entity))).sort(), [logs]);
  const users = useMemo(() => Array.from(new Set(logs.map((l) => l.user))).sort(), [logs]);
  const rows = useMemo(() => logs.filter((l) => (!action || l.action === action) && (!entity || l.entity === entity) && (!user || l.user === user) && inRange(localDay(l.at), range.from, range.to) && (!q || l.details.toLowerCase().includes(q.toLowerCase()))), [logs, action, entity, user, range, q]);

  const cols: Column<AuditLog>[] = [
    { key: 'at', header: 'Timestamp', cell: (l) => <span className="whitespace-nowrap tabular text-slate-600">{fmtDateTime(l.at)}</span>, sort: (l) => l.at, width: '170px' },
    { key: 'user', header: 'User', cell: (l) => <div className="min-w-0 max-w-[160px]"><div className="truncate font-medium">{l.user}</div><div className="truncate text-[11px] capitalize text-slate-500">{l.role}</div></div>, sort: (l) => l.user },
    { key: 'action', header: 'Action', cell: (l) => <Badge tone={tone[l.action]}>{titleCase(l.action)}</Badge> },
    { key: 'entity', header: 'Entity', cell: (l) => l.entity, hideBelow: 'sm' },
    { key: 'details', header: 'Details', cell: (l) => <span className="block max-w-[480px] truncate text-slate-600" title={l.details}>{l.details}</span>, hideBelow: 'md' },
  ];

  return (
    <div className="space-y-4">
      <PageHeader title="Audit logs" description="Immutable history of transactions and changes across the system." actions={<Button icon={<Download className="h-3.5 w-3.5" />} onClick={() => downloadCSV('audit-logs', rows.map((l) => ({ Timestamp: l.at, User: l.user, Role: l.role, Action: l.action, Entity: l.entity, EntityId: l.entityId ?? '', Details: l.details })))}>Export</Button>} />
      <Panel>
        <Toolbar>
          <SearchInput value={q} onChange={setQ} placeholder="Search details…" />
          <Select className="w-36" value={action} onChange={(e) => setAction(e.target.value)} aria-label="Action"><option value="">All actions</option>{Object.keys(tone).map((a) => <option key={a} value={a}>{titleCase(a)}</option>)}</Select>
          <Select className="w-40" value={entity} onChange={(e) => setEntity(e.target.value)} aria-label="Entity"><option value="">All entities</option>{entities.map((e) => <option key={e}>{e}</option>)}</Select>
          <Select className="w-40" value={user} onChange={(e) => setUser(e.target.value)} aria-label="User"><option value="">All users</option>{users.map((u) => <option key={u}>{u}</option>)}</Select>
          <DateRange value={range} onChange={setRange} />
        </Toolbar>
        <DataTable columns={cols} rows={rows} rowKey={(l) => l.id} loading={loading} pageSize={20} dense defaultSort={{ key: 'at', dir: 'desc' }} empty={{ title: 'No activity found', icon: <History className="h-5 w-5" /> }} />
      </Panel>
    </div>
  );
}
