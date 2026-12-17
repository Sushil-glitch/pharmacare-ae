import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type ToastKind = 'success' | 'error' | 'info' | 'warning';
export interface Toast { id: number; kind: ToastKind; title: string; message?: string }

interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel?: string;
  tone?: 'danger' | 'primary';
}

interface UIState {
  sidebarCollapsed: boolean;
  mobileNavOpen: boolean;
  toggleSidebar: () => void;
  setMobileNav: (v: boolean) => void;
  toasts: Toast[];
  pushToast: (t: Omit<Toast, 'id'>) => void;
  dismissToast: (id: number) => void;
  confirm: (ConfirmOptions & { resolve: (v: boolean) => void }) | null;
  setConfirm: (c: UIState['confirm']) => void;
}

let tid = 0;
export const useUI = create<UIState>()(
  persist(
    (set, get) => ({
      sidebarCollapsed: false,
      mobileNavOpen: false,
      toggleSidebar: () => set({ sidebarCollapsed: !get().sidebarCollapsed }),
      setMobileNav: (mobileNavOpen) => set({ mobileNavOpen }),
      toasts: [],
      pushToast: (t) => {
        const id = ++tid;
        set({ toasts: [...get().toasts.slice(-3), { ...t, id }] });
        setTimeout(() => get().dismissToast(id), t.kind === 'error' ? 5000 : 3200);
      },
      dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
      confirm: null,
      setConfirm: (confirm) => set({ confirm }),
    }),
    { name: 'pharmacare-ui', partialize: (s) => ({ sidebarCollapsed: s.sidebarCollapsed }) },
  ),
);

export const toast = {
  success: (title: string, message?: string) => useUI.getState().pushToast({ kind: 'success', title, message }),
  error: (title: string, message?: string) => useUI.getState().pushToast({ kind: 'error', title, message }),
  info: (title: string, message?: string) => useUI.getState().pushToast({ kind: 'info', title, message }),
  warning: (title: string, message?: string) => useUI.getState().pushToast({ kind: 'warning', title, message }),
};

export const confirmDialog = (o: ConfirmOptions) =>
  new Promise<boolean>((resolve) => useUI.getState().setConfirm({ ...o, resolve }));
