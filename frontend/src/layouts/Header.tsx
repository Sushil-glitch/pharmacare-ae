import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Bell, LogOut, Menu, Plus, Settings, User } from 'lucide-react';
import { ALL_NAV } from '@/routes/nav';
import { useAuth } from '@/store/auth';
import { useCart } from '@/features/pos/cartStore';
import { useUI } from '@/store/ui';
import { toast } from '@/store/ui';
import { useNotifications, usePermissions } from '@/hooks';
import { authService } from '@/services/auth.service';
import { errorMessage } from '@/services/client';
import { TEST_ACCOUNTS } from '@/mocks/users';
import { Button, MenuItem, Popover } from '@/components/ui';
import { RoleBadge } from '@/components/common/status';
import { cn } from '@/utils/cn';
import { useDb } from '@/store/db';

export function Header() {
  const user = useAuth((s) => s.user)!;
  const setMobile = useUI((s) => s.setMobileNav);
  const [switching, setSwitching] = useState(false);
  const loc = useLocation();
  const nav = useNavigate();
  const { can } = usePermissions();
  const { unread, list } = useNotifications();
  const markRead = useDb((s) => s.markNotificationsRead);
  const current = ALL_NAV.find((n) => loc.pathname.startsWith(n.to));
  const initials = user.name.replace('Dr. ', '').split(' ').map((p) => p[0]).slice(0, 2).join('');

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-3 border-b border-line bg-white/90 px-4 backdrop-blur lg:px-6">
      <button className="-ml-1 rounded-md p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden" onClick={() => setMobile(true)} aria-label="Open menu">
        <Menu className="h-5 w-5" />
      </button>
      <div className="flex min-w-0 flex-1 items-center gap-2 text-[13px]">
        <Link to="/" className="hidden text-slate-400 transition-colors hover:text-ink sm:inline">PharmaCare</Link>
        <span className="hidden text-slate-300 sm:inline">/</span>
        <span className="truncate font-medium text-ink">{current?.label ?? 'Page'}</span>
      </div>
      {can('pos') && !loc.pathname.startsWith('/pos') && (
        <span className="hidden sm:block">
          <Button variant="primary" size="sm" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => nav('/pos')}>
            New bill
          </Button>
        </span>
      )}
      <Popover
        className="w-[340px] max-w-[calc(100vw-2rem)]"
        trigger={({ toggle, open }) => (
          <button onClick={toggle} aria-label="Notifications" className={cn('relative rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-ink', open && 'bg-slate-100 text-ink')}>
            <Bell className="h-[18px] w-[18px]" />
            {unread.length > 0 && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-red-500 ring-2 ring-white" />}
          </button>
        )}
      >
        {(close) => (
          <div>
            <div className="flex items-center justify-between border-b border-line px-3 py-2.5">
              <span className="text-[13px] font-semibold">Notifications</span>
              {unread.length > 0 && (
                <button className="text-xs font-medium text-primary hover:underline" onClick={() => markRead(unread.map((n) => n.id))}>
                  Mark all read
                </button>
              )}
            </div>
            <div className="max-h-80 overflow-y-auto">
              {unread.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-slate-500">You're all caught up.</div>
              ) : (
                unread.slice(0, 8).map((n) => (
                  <button
                    key={n.id}
                    className="flex w-full gap-2.5 border-b border-line px-3 py-2.5 text-left last:border-0 hover:bg-slate-50"
                    onClick={() => {
                      markRead([n.id]);
                      close();
                      nav(n.link);
                    }}
                  >
                    <span className={cn('mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full', n.severity === 'critical' ? 'bg-red-500' : n.severity === 'warning' ? 'bg-amber-500' : 'bg-sky-500')} />
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-medium text-ink">{n.title}</span>
                      <span className="block truncate text-xs text-slate-500">{n.message}</span>
                    </span>
                  </button>
                ))
              )}
            </div>
            <button className="w-full border-t border-line px-3 py-2 text-center text-xs font-medium text-primary hover:bg-slate-50" onClick={() => { close(); nav('/notifications'); }}>
              View all {list.length} alerts
            </button>
          </div>
        )}
      </Popover>
      <Popover
        className="w-60"
        trigger={({ toggle }) => (
          <button onClick={toggle} className="flex items-center gap-2 rounded-md py-1 pl-1 pr-1.5 hover:bg-slate-100" aria-label="Account menu">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-100 text-[11px] font-semibold text-primary-800">{initials}</span>
            <span className="hidden max-w-[140px] text-left leading-tight md:block">
              <span className="block truncate text-[13px] font-medium">{user.name}</span>
              <span className="block truncate text-[11px] capitalize text-slate-500">{user.role}</span>
            </span>
          </button>
        )}
      >
        {(close) => (
          <div className="py-1">
            <div className="border-b border-line px-3 pb-2.5 pt-1.5">
              <div className="truncate text-[13px] font-medium">{user.name}</div>
              <div className="truncate text-xs text-slate-500">{user.email}</div>
              <div className="mt-1.5"><RoleBadge role={user.role} /></div>
            </div>
            {can('settings') && <MenuItem icon={<Settings className="h-4 w-4" />} onClick={() => { close(); nav('/settings'); }}>Settings</MenuItem>}
            {can('staff') && <MenuItem icon={<User className="h-4 w-4" />} onClick={() => { close(); nav('/staff'); }}>Staff & roles</MenuItem>}
            <div className="my-1 border-t border-line px-3 py-1.5">
              <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Switch role (testing)</div>
              <div className="grid grid-cols-3 gap-1">
                {TEST_ACCOUNTS.map((a) => (
                  <button
                    key={a.role}
                    type="button"
                    disabled={user.role === a.role || switching}
                    onClick={async () => {
                      setSwitching(true);
                      close();
                      try {
                        useCart.getState().reset();
                        await authService.login(a.email, a.password);
                        nav('/app', { replace: true });
                        toast.success(`Switched to ${a.label}`);
                      } catch (e) {
                        toast.error('Switch failed', errorMessage(e));
                      } finally {
                        setSwitching(false);
                      }
                    }}
                    className={cn(
                      'rounded border px-1.5 py-1 text-[11px] font-medium transition-colors',
                      user.role === a.role
                        ? 'border-primary bg-primary-50 text-primary-800 cursor-default'
                        : 'border-line bg-white text-slate-600 hover:border-slate-300',
                    )}
                  >
                    {a.label}
                  </button>
                ))}
              </div>
            </div>
            <MenuItem danger icon={<LogOut className="h-4 w-4 text-red-500" />} onClick={async () => { close(); await authService.logout(); nav('/login'); }}>
              Sign out
            </MenuItem>
          </div>
        )}
      </Popover>
    </header>
  );
}
