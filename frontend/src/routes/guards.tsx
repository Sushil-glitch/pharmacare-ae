import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '@/store/auth';
import { usePermissions } from '@/hooks';
import type { Permission } from '@/types';
import { EmptyState } from '@/components/ui';
import { ALL_NAV } from './nav';

export function RequireAuth({ children }: { children: ReactNode }) {
  const user = useAuth((s) => s.user);
  const loc = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  return <>{children}</>;
}

export function RequirePerm({ perm, children }: { perm: Permission; children: ReactNode }) {
  const { can } = usePermissions();
  if (!can(perm))
    return <EmptyState icon={<ShieldAlert className="h-5 w-5" />} title="Access restricted" description="Your role does not have permission to view this page. Contact an administrator if you need access." className="py-24" />;
  return <>{children}</>;
}

/** First page the current role may open */
export function HomeRedirect() {
  const { can } = usePermissions();
  const first = ALL_NAV.find((n) => can(n.perm));
  return <Navigate to={first?.to ?? '/login'} replace />;
}

export function GuestOnly({ children }: { children: ReactNode }) {
  const user = useAuth((s) => s.user);
  if (user) return <Navigate to="/app" replace />;
  return <>{children}</>;
}
