import { useEffect } from 'react';
import { RouterProvider } from 'react-router-dom';
import { router } from '@/routes';
import { ConfirmHost, Toaster } from '@/components/ui';
import { authService } from '@/services/auth.service';
import { HttpError } from '@/services/client';
import { useAuth } from '@/store/auth';
import { useDb } from '@/store/db';

export default function App() {
  const userId = useAuth((s) => s.user?.id);

  useEffect(() => {
    // Hydrate session and database state from backend cookie if a session exists
    if (useAuth.getState().user) {
      authService
        .me()
        .then((user) => {
          useAuth.getState().setUser(user);
          return useDb.getState().hydrate();
        })
        .catch((err) => {
          if (err instanceof HttpError && err.status === 401) {
            useAuth.getState().setUser(null);
            useDb.getState().reset();
          }
        });
    }

    // Branded boot loader: keep it visible briefly, then fade out.
    const el = document.getElementById('boot');
    const t = setTimeout(() => {
      el?.classList.add('hide');
      setTimeout(() => el?.remove(), 400);
    }, 650);
    return () => clearTimeout(t);
  }, []);

  // Keep data synchronized across roles/tabs (focus + periodic background sync)
  useEffect(() => {
    if (!userId) return;
    const sync = () => {
      if (document.visibilityState === 'visible') {
        useDb.getState().hydrate().catch(() => {});
      }
    };
    window.addEventListener('focus', sync);
    document.addEventListener('visibilitychange', sync);
    const interval = setInterval(sync, 20000);
    return () => {
      window.removeEventListener('focus', sync);
      document.removeEventListener('visibilitychange', sync);
      clearInterval(interval);
    };
  }, [userId]);

  return (
    <>
      <RouterProvider router={router} />
      <Toaster />
      <ConfirmHost />
    </>
  );
}
