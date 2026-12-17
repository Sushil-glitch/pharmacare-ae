import { Fragment, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Pencil, Plus, Trash2, UserCog } from 'lucide-react';
import type { Permission, Role, Staff as StaffT } from '@/types';
import { useDb } from '@/store/db';
import { useAuth } from '@/store/auth';
import { usePageLoad } from '@/hooks';
import { Badge, Button, Cell, Checkbox, DataTable, Field, Input, Modal, PageHeader, Panel, SearchInput, Select, Switch, Tabs, Toolbar, type Column } from '@/components/ui';
import { RoleBadge } from '@/components/common/status';
import { ALL_PERMISSIONS } from '@/mocks/seed';
import { staffService } from '@/services';
import { errorMessage } from '@/services/client';
import { confirmDialog, toast } from '@/store/ui';
import { fmtDate, fmtDateTime } from '@/utils/format';

const schema = z.object({
  name: z.string().trim().min(2, 'Name is required'),
  email: z.string().trim().email('Invalid email'),
  phone: z.string().trim().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit mobile'),
  role: z.enum(['admin', 'pharmacist', 'cashier']),
  active: z.boolean(),
  password: z.string().optional(),
});
type F = z.infer<typeof schema>;

function StaffForm({ open, onClose, staff }: { open: boolean; onClose: () => void; staff: StaffT | null }) {
  const { register, handleSubmit, reset, watch, setValue, formState: { errors, isSubmitting } } = useForm<F>({ resolver: zodResolver(schema) });
  useEffect(() => {
    if (open) {
      reset(
        staff
          ? { name: staff.name, email: staff.email, phone: staff.phone, role: staff.role, active: staff.active, password: '' }
          : { name: '', email: '', phone: '', role: 'cashier', active: true, password: '' },
      );
    }
  }, [open, staff, reset]);
  const submit = async (v: F) => {
    if (!staff && (!v.password || v.password.length < 8)) {
      toast.error('Password required', 'Enter a password of at least 8 characters');
      return;
    }
    try {
      await staffService.save({ ...v, id: staff?.id, password: v.password || undefined });
      toast.success(staff ? 'Staff updated' : 'Staff added', v.name);
      onClose();
    } catch (e) {
      toast.error('Could not save', errorMessage(e));
    }
  };
  return (
    <Modal open={open} onClose={onClose} title={staff ? 'Edit staff member' : 'Add staff member'} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={isSubmitting} onClick={handleSubmit(submit)}>Save</Button></>}>
      <form noValidate onSubmit={handleSubmit(submit)} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Full name" required error={errors.name?.message} className="sm:col-span-2"><Input invalid={!!errors.name} {...register('name')} /></Field>
        <Field label="Email (login)" required error={errors.email?.message}><Input type="email" invalid={!!errors.email} {...register('email')} /></Field>
        <Field label="Mobile" required error={errors.phone?.message}><Input maxLength={10} inputMode="numeric" invalid={!!errors.phone} {...register('phone')} /></Field>
        <Field label="Role"><Select {...register('role')}><option value="admin">Admin</option><option value="pharmacist">Pharmacist</option><option value="cashier">Cashier</option></Select></Field>
        <div className="flex items-end"><div className="w-full rounded-md border border-line px-3 py-2"><Switch checked={watch('active')} onChange={(v) => setValue('active', v)} label="Account active" /></div></div>
        <Field label={staff ? 'New password (leave blank to keep)' : 'Password (min 8 chars)'} required={!staff} error={errors.password?.message} className="sm:col-span-2">
          <Input type="password" placeholder={staff ? '••••••••' : 'Minimum 8 characters'} {...register('password')} />
        </Field>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

function PermissionMatrix() {
  const perms = useDb((s) => s.settings.permissions);
  const [draft, setDraft] = useState(perms);
  const [busy, setBusy] = useState(false);
  useEffect(() => setDraft(perms), [perms]);
  const groups = useMemo(() => Array.from(new Set(ALL_PERMISSIONS.map((p) => p.group))), []);
  const dirty = (['pharmacist', 'cashier'] as Role[]).some((r) => [...draft[r]].sort().join() !== [...perms[r]].sort().join());
  const toggle = (role: Role, p: Permission, v: boolean) => setDraft({ ...draft, [role]: v ? [...draft[role], p] : draft[role].filter((x) => x !== p) });
  const save = async () => {
    setBusy(true);
    try { await staffService.setPermissions('pharmacist', draft.pharmacist); await staffService.setPermissions('cashier', draft.cashier); toast.success('Permissions updated', 'Changes apply immediately to signed-in users.'); }
    catch (e) { toast.error('Failed', errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        <p className="text-xs text-slate-500">Admins always have full access. Toggle module access for other roles.</p>
        <div className="flex gap-2"><Button size="sm" disabled={!dirty} onClick={() => setDraft(perms)}>Discard</Button><Button size="sm" variant="primary" disabled={!dirty} loading={busy} onClick={save}>Save permissions</Button></div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-[13px]">
          <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-2 text-left">Permission</th>{(['admin', 'pharmacist', 'cashier'] as Role[]).map((r) => <th key={r} className="w-32 px-4 py-2 text-center">{r}</th>)}</tr></thead>
          <tbody>
            {groups.map((g) => (
              <Fragment key={g}>
                <tr className="border-t border-line bg-slate-50/50"><td colSpan={4} className="px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{g}</td></tr>
                {ALL_PERMISSIONS.filter((p) => p.group === g).map((p) => (
                  <tr key={p.key} className="border-t border-line">
                    <td className="px-4 py-2">{p.label}</td>
                    <td className="px-4 py-2"><div className="flex justify-center"><Checkbox checked disabled onChange={() => {}} /></div></td>
                    {(['pharmacist', 'cashier'] as Role[]).map((r) => <td key={r} className="px-4 py-2"><div className="flex justify-center"><Checkbox checked={draft[r].includes(p.key)} onChange={(v) => toggle(r, p.key, v)} /></div></td>)}
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function Staff() {
  const loading = usePageLoad();
  const staff = useDb((s) => s.staff);
  const me = useAuth((s) => s.user);
  const [tab, setTab] = useState<'staff' | 'permissions'>('staff');
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState<StaffT | null>(null);
  const rows = staff.filter((s) => (!q || [s.name, s.email, s.phone].some((x) => x.toLowerCase().includes(q.toLowerCase()))) && (!role || s.role === role));

  const toggleActive = async (s: StaffT) => {
    try { await staffService.save({ ...s, active: !s.active }); toast.success(s.active ? 'Account deactivated' : 'Account activated', s.name); } catch (e) { toast.error('Failed', errorMessage(e)); }
  };
  const del = async (s: StaffT) => {
    if (!(await confirmDialog({ title: `Remove ${s.name}?`, message: 'Their history stays in audit logs. Consider deactivating instead.', confirmLabel: 'Remove', tone: 'danger' }))) return;
    try { await staffService.remove(s.id); toast.success('Staff removed'); } catch (e) { toast.error('Cannot remove', errorMessage(e)); }
  };

  const cols: Column<StaffT>[] = [
    { key: 'name', header: 'Name', cell: (s) => <Cell title={<span className="flex items-center gap-1.5"><span className="truncate">{s.name}</span>{s.id === me?.id && <Badge tone="primary">You</Badge>}</span>} sub={s.email} />, sort: (s) => s.name },
    { key: 'phone', header: 'Mobile', cell: (s) => <span className="tabular">{s.phone}</span>, hideBelow: 'md' },
    { key: 'role', header: 'Role', cell: (s) => <RoleBadge role={s.role} />, sort: (s) => s.role },
    { key: 'joined', header: 'Joined', cell: (s) => fmtDate(s.joinedOn), hideBelow: 'lg' },
    { key: 'last', header: 'Last login', cell: (s) => <span className="whitespace-nowrap text-slate-600">{fmtDateTime(s.lastLogin)}</span>, hideBelow: 'lg' },
    { key: 'status', header: 'Status', cell: (s) => <div onClick={(e) => e.stopPropagation()}><Switch checked={s.active} onChange={() => toggleActive(s)} disabled={s.id === me?.id} label={s.active ? 'Active' : 'Inactive'} /></div>, hideBelow: 'sm' },
    { key: 'act', header: '', align: 'right', cell: (s) => (
      <div className="flex justify-end gap-0.5" onClick={(e) => e.stopPropagation()}>
        <Button iconOnly size="xs" variant="ghost" aria-label="Edit" icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => { setEdit(s); setOpen(true); }} />
        <Button iconOnly size="xs" variant="ghost" aria-label="Remove" disabled={s.id === me?.id} icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => del(s)} />
      </div>
    ) },
  ];

  return (
    <div className="space-y-4">
      <PageHeader title="Staff" description="Team accounts, roles and module permissions." actions={tab === 'staff' && <Button variant="primary" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => { setEdit(null); setOpen(true); }}>Add staff</Button>} />
      <Panel>
        <div className="border-b border-line px-3 py-2"><Tabs value={tab} onChange={setTab} tabs={[{ value: 'staff', label: 'Team', count: staff.length }, { value: 'permissions', label: 'Roles & permissions' }]} /></div>
        {tab === 'staff' ? (
          <>
            <Toolbar>
              <SearchInput value={q} onChange={setQ} placeholder="Name, email, mobile…" />
              <Select className="w-36" value={role} onChange={(e) => setRole(e.target.value)} aria-label="Role"><option value="">All roles</option><option value="admin">Admin</option><option value="pharmacist">Pharmacist</option><option value="cashier">Cashier</option></Select>
            </Toolbar>
            <DataTable columns={cols} rows={rows} rowKey={(s) => s.id} loading={loading} onRowClick={(s) => { setEdit(s); setOpen(true); }} empty={{ title: 'No staff found', icon: <UserCog className="h-5 w-5" /> }} />
          </>
        ) : (
          <PermissionMatrix />
        )}
      </Panel>
      <StaffForm open={open} onClose={() => setOpen(false)} staff={edit} />
    </div>
  );
}
