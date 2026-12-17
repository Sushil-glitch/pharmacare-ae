import { Suspense } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { PageFade, Skeleton } from '@/components/ui';
import { cn } from '@/utils/cn';

export const RouteFallback = () => (
  <div className="space-y-3">
    <Skeleton className="h-6 w-48" />
    <Skeleton className="h-4 w-72" />
    <Skeleton className="mt-4 h-64 w-full rounded-lg" />
  </div>
);

export function AppLayout() {
  const loc = useLocation();
  const fullBleed = loc.pathname.startsWith('/pos');
  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header />
        <main className={cn('min-w-0 flex-1', fullBleed ? 'p-3 lg:p-4' : 'mx-auto w-full max-w-[1440px] p-4 lg:p-6')}>
          <Suspense fallback={<RouteFallback />}>
            <PageFade key={loc.pathname}>
              <Outlet />
            </PageFade>
          </Suspense>
        </main>
      </div>
    </div>
  );
}
