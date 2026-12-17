import {
  BarChart3, Bell, Boxes, Building2, CalendarClock, FileText, History, LayoutDashboard, PackagePlus, Pill, ReceiptText,
  ScanBarcode, Settings, Undo2, UserCog, Users, Wallet, type LucideIcon,
} from 'lucide-react';
import type { Permission } from '@/types';

export interface NavItem { to: string; label: string; icon: LucideIcon; perm: Permission; badge?: 'notifications' | 'rx' | 'returns' }
export const NAV: { group: string; items: NavItem[] }[] = [
  { group: 'Overview', items: [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, perm: 'dashboard' },
    { to: '/notifications', label: 'Notifications', icon: Bell, perm: 'notifications', badge: 'notifications' },
  ] },
  { group: 'Sales', items: [
    { to: '/pos', label: 'POS Billing', icon: ScanBarcode, perm: 'pos' },
    { to: '/billing', label: 'Billing History', icon: ReceiptText, perm: 'billing.history' },
    { to: '/customers', label: 'Customers', icon: Users, perm: 'customers' },
    { to: '/prescriptions', label: 'Prescriptions', icon: FileText, perm: 'prescriptions', badge: 'rx' },
    { to: '/returns', label: 'Returns & Refunds', icon: Undo2, perm: 'returns', badge: 'returns' },
  ] },
  { group: 'Stock', items: [
    { to: '/medicines', label: 'Medicines', icon: Pill, perm: 'medicines' },
    { to: '/inventory', label: 'Inventory', icon: Boxes, perm: 'inventory' },
    { to: '/expiry', label: 'Expiry', icon: CalendarClock, perm: 'expiry' },
  ] },
  { group: 'Procurement', items: [
    { to: '/purchases', label: 'Purchases', icon: PackagePlus, perm: 'purchases' },
    { to: '/suppliers', label: 'Suppliers', icon: Building2, perm: 'suppliers' },
  ] },
  { group: 'Finance', items: [
    { to: '/expenses', label: 'Expenses', icon: Wallet, perm: 'expenses' },
    { to: '/reports', label: 'Reports', icon: BarChart3, perm: 'reports' },
  ] },
  { group: 'Administration', items: [
    { to: '/staff', label: 'Staff', icon: UserCog, perm: 'staff' },
    { to: '/audit', label: 'Audit Logs', icon: History, perm: 'audit' },
    { to: '/settings', label: 'Settings', icon: Settings, perm: 'settings' },
  ] },
];
export const ALL_NAV = NAV.flatMap((g) => g.items);
