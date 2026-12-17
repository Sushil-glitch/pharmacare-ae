import { lazy, Suspense, type ReactNode } from 'react';
import { createBrowserRouter } from 'react-router-dom';
import { AppLayout } from '@/layouts/AppLayout';
import { GuestOnly, HomeRedirect, RequireAuth, RequirePerm } from './guards';
import type { Permission } from '@/types';

const Home = lazy(() => import('@/pages/Home'));
const Login = lazy(() => import('@/pages/auth/Login'));
const ForgotPassword = lazy(() => import('@/pages/auth/ForgotPassword'));
const Dashboard = lazy(() => import('@/pages/Dashboard'));
const Pos = lazy(() => import('@/pages/pos/PosPage'));
const Billing = lazy(() => import('@/pages/BillingHistory'));
const Medicines = lazy(() => import('@/pages/Medicines'));
const Inventory = lazy(() => import('@/pages/Inventory'));
const Purchases = lazy(() => import('@/pages/purchases/Purchases'));
const PurchaseForm = lazy(() => import('@/pages/purchases/PurchaseForm'));
const Suppliers = lazy(() => import('@/pages/Suppliers'));
const Customers = lazy(() => import('@/pages/Customers'));
const Prescriptions = lazy(() => import('@/pages/Prescriptions'));
const Expiry = lazy(() => import('@/pages/Expiry'));
const Returns = lazy(() => import('@/pages/Returns'));
const Expenses = lazy(() => import('@/pages/Expenses'));
const Reports = lazy(() => import('@/pages/Reports'));
const Notifications = lazy(() => import('@/pages/Notifications'));
const Staff = lazy(() => import('@/pages/Staff'));
const Audit = lazy(() => import('@/pages/AuditLogs'));
const Settings = lazy(() => import('@/pages/Settings'));
const NotFound = lazy(() => import('@/pages/NotFound'));

const guard = (perm: Permission, el: ReactNode) => <RequirePerm perm={perm}>{el}</RequirePerm>;
const guest = (el: ReactNode) => (
  <GuestOnly>
    <Suspense fallback={null}>{el}</Suspense>
  </GuestOnly>
);

export const router = createBrowserRouter([
  { path: '/', element: <Suspense fallback={null}><Home /></Suspense> },
  { path: '/app', element: <RequireAuth><HomeRedirect /></RequireAuth> },
  { path: '/login', element: guest(<Login />) },
  { path: '/forgot-password', element: guest(<ForgotPassword />) },
  {
    path: '/',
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
