import { Link, NavLink } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronsLeft, X } from 'lucide-react';
import { NAV } from '@/routes/nav';
import { usePermissions, useNotifications } from '@/hooks';
import { useUI } from '@/store/ui';
import { useDb } from '@/store/db';
import { cn } from '@/utils/cn';
import { Brand } from './Brand';

function NavList({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const { can } = usePermissions();
  const { unread } = useNotifications();
  const pendingRx = useDb((s) => s.prescriptions.filter((p) => p.status === 'pending').length);
  const pendingRet = useDb((s) => s.returns.filter((p) => p.status === 'pending').length);
  const badges = { notifications: unread.length, rx: pendingRx, returns: pendingRet };
  return (
    <nav className="flex-1 overflow-y-auto overflow-x-hidden px-2 py-3" aria-label="Main">
      {NAV.map((g) => {
        const items = g.items.filter((i) => can(i.perm));
        if (!items.length) return null;
        return (
          <div key={g.group} className="mb-3">
            {!collapsed ? (
              <div className="truncate px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">{g.group}</div>
            ) : (
              <div className="mx-auto mb-1 h-px w-6 bg-line" />
            )}
            {items.map((i) => {
              const count = i.badge ? badges[i.badge] : 0;
              return (
                <NavLink
                  key={i.to}
                  to={i.to}
                  onClick={onNavigate}
                  title={collapsed ? i.label : undefined}
                  className={({ isActive }) =>
                    cn(
                      'group relative mb-px flex h-8 items-center gap-2.5 rounded-md px-2.5 text-[13px] font-medium transition-colors',
                      isActive ? 'bg-primary-50 text-primary-800' : 'text-slate-600 hover:bg-slate-100 hover:text-ink',
                      collapsed && 'justify-center px-0',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && <motion.span layoutId="nav-active" className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-primary" transition={{ duration: 0.2 }} />}
                      <i.icon className={cn('h-4 w-4 shrink-0', isActive ? 'text-primary' : 'text-slate-400 group-hover:text-slate-600')} />
                      {!collapsed && <span className="min-w-0 flex-1 truncate">{i.label}</span>}
                      {count > 0 &&
                        (collapsed ? (
                          <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-red-500" />
                        ) : (
                          <span className="rounded bg-slate-100 px-1.5 text-[10px] font-semibold tabular text-slate-600 group-hover:bg-white">{count > 99 ? '99+' : count}</span>
                        ))}
                    </>
                  )}
                </NavLink>
              );
            })}
          </div>
        );
      })}
    </nav>
  );
}

export function Sidebar() {
  const collapsed = useUI((s) => s.sidebarCollapsed);
  const toggle = useUI((s) => s.toggleSidebar);
  const mobileOpen = useUI((s) => s.mobileNavOpen);
  const setMobile = useUI((s) => s.setMobileNav);
  return (
    <>
      <aside className={cn('sticky top-0 hidden h-screen shrink-0 flex-col border-r border-line bg-white transition-[width] duration-200 lg:flex', collapsed ? 'w-[60px]' : 'w-[232px]')}>
        <div className={cn('flex h-14 items-center border-b border-line', collapsed ? 'justify-center px-2' : 'px-4')}>
          <Link to="/" className="min-w-0 rounded-md focus-visible:outline-primary" aria-label="PharmaCare home">
            <Brand collapsed={collapsed} />
          </Link>
        </div>
        <NavList collapsed={collapsed} />
        <button onClick={toggle} className="flex h-10 items-center gap-2 border-t border-line px-4 text-xs text-slate-500 hover:bg-slate-50 hover:text-ink" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
          <ChevronsLeft className={cn('h-4 w-4 shrink-0 transition-transform', collapsed && 'mx-auto rotate-180')} />
          {!collapsed && <span>Collapse</span>}
        </button>
      </aside>
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <motion.div className="absolute inset-0 bg-slate-900/40" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMobile(false)} />
            <motion.aside className="absolute inset-y-0 left-0 flex w-64 flex-col bg-white shadow-xl" initial={{ x: -280 }} animate={{ x: 0 }} exit={{ x: -280 }} transition={{ duration: 0.22 }}>
              <div className="flex h-14 items-center justify-between border-b border-line px-4">
                <Link to="/" onClick={() => setMobile(false)} className="min-w-0 rounded-md focus-visible:outline-primary" aria-label="PharmaCare home">
                  <Brand />
                </Link>
                <button onClick={() => setMobile(false)} aria-label="Close menu" className="rounded p-1 text-slate-400 hover:bg-slate-100">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <NavList collapsed={false} onNavigate={() => setMobile(false)} />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
