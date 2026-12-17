import { lazy, Suspense, type ComponentType, type ReactNode } from 'react';
import { createBrowserRouter, Link, useRouteError } from 'react-router-dom';
import { AppLayout } from '@/layouts/AppLayout';
import { GuestOnly, HomeRedirect, RequireAuth, RequirePerm } from './guards';
import type { Permission } from '@/types';

function RouteError() {
  const err = useRouteError();
  const message = err instanceof Error ? err.message : 'Something went wrong while loading this page.';
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-bg px-4 text-center text-ink">
      <div className="w-full max-w-md rounded-lg border border-line bg-surface p-6 shadow-sm">
        <h1 className="text-base font-semibold">Unable to load page</h1>
        <p className="mt-1.5 text-xs text-slate-500">{message}</p>
        <div className="mt-4 flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="h-8 rounded-md bg-primary px-3 text-xs font-medium text-white hover:bg-primary-800"
          >
            Reload page
          </button>
          <Link
            to="/"
            className="flex h-8 items-center rounded-md border border-line bg-white px-3 text-xs font-medium text-ink hover:bg-slate-50"
          >
            Back to home
          </Link>
        </div>
      </div>
    </div>
  );
}

/** Reloads once when a stale lazy-loaded chunk 404s after a new deployment. */
function lazyRetry<T extends { default: ComponentType<unknown> }>(factory: () => Promise<T>) {
  return lazy(async () => {
    const key = 'pharmacare_chunk_retry';
    try {
      const mod = await factory();
      sessionStorage.removeItem(key);
      return mod;
    } catch (err) {
      if (!sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, '1');
        window.location.reload();
        return new Promise<T>(() => {});
      }
      sessionStorage.removeItem(key);
      throw err;
    }
  });
}

const Home = lazyRetry(() => import('@/pages/Home'));
const Login = lazyRetry(() => import('@/pages/auth/Login'));
const ForgotPassword = lazyRetry(() => import('@/pages/auth/ForgotPassword'));
const Dashboard = lazyRetry(() => import('@/pages/Dashboard'));
const Pos = lazyRetry(() => import('@/pages/pos/PosPage'));
const Billing = lazyRetry(() => import('@/pages/BillingHistory'));
const Medicines = lazyRetry(() => import('@/pages/Medicines'));
const Inventory = lazyRetry(() => import('@/pages/Inventory'));
const Purchases = lazyRetry(() => import('@/pages/purchases/Purchases'));
const PurchaseForm = lazyRetry(() => import('@/pages/purchases/PurchaseForm'));
const Suppliers = lazyRetry(() => import('@/pages/Suppliers'));
const Customers = lazyRetry(() => import('@/pages/Customers'));
const Prescriptions = lazyRetry(() => import('@/pages/Prescriptions'));
const Expiry = lazyRetry(() => import('@/pages/Expiry'));
const Returns = lazyRetry(() => import('@/pages/Returns'));
const Expenses = lazyRetry(() => import('@/pages/Expenses'));
const Reports = lazyRetry(() => import('@/pages/Reports'));
const Notifications = lazyRetry(() => import('@/pages/Notifications'));
const Staff = lazyRetry(() => import('@/pages/Staff'));
const Audit = lazyRetry(() => import('@/pages/AuditLogs'));
const Settings = lazyRetry(() => import('@/pages/Settings'));
const NotFound = lazyRetry(() => import('@/pages/NotFound'));

const guard = (perm: Permission, el: ReactNode) => <RequirePerm perm={perm}>{el}</RequirePerm>;
const guest = (el: ReactNode) => (
  <GuestOnly>
    <Suspense fallback={null}>{el}</Suspense>
  </GuestOnly>
);

export const router = createBrowserRouter([
  { path: '/', element: <Suspense fallback={null}><Home /></Suspense>, errorElement: <RouteError /> },
  { path: '/app', element: <RequireAuth><HomeRedirect /></RequireAuth>, errorElement: <RouteError /> },
  { path: '/login', element: guest(<Login />), errorElement: <RouteError /> },
  { path: '/forgot-password', element: guest(<ForgotPassword />), errorElement: <RouteError /> },
  {
    path: '/',
    errorElement: <RouteError />,
    element: (
      <RequireAuth>
        <AppLayout />
      </RequireAuth>
    ),
    children: [
      { path: 'dashboard', element: guard('dashboard', <Dashboard />) },
      { path: 'pos', element: guard('pos', <Pos />) },
      { path: 'billing', element: guard('billing.history', <Billing />) },
      { path: 'medicines', element: guard('medicines', <Medicines />) },
      { path: 'inventory', element: guard('inventory', <Inventory />) },
      { path: 'purchases', element: guard('purchases', <Purchases />) },
      { path: 'purchases/new', element: guard('purchases', <PurchaseForm />) },
      { path: 'suppliers', element: guard('suppliers', <Suppliers />) },
      { path: 'customers', element: guard('customers', <Customers />) },
      { path: 'prescriptions', element: guard('prescriptions', <Prescriptions />) },
      { path: 'expiry', element: guard('expiry', <Expiry />) },
      { path: 'returns', element: guard('returns', <Returns />) },
      { path: 'expenses', element: guard('expenses', <Expenses />) },
      { path: 'reports', element: guard('reports', <Reports />) },
      { path: 'notifications', element: guard('notifications', <Notifications />) },
      { path: 'staff', element: guard('staff', <Staff />) },
      { path: 'audit', element: guard('audit', <Audit />) },
      { path: 'settings', element: guard('settings', <Settings />) },
      { path: '*', element: <NotFound /> },
    ],
  },
]);
