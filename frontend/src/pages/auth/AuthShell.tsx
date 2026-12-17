import type { ReactNode } from 'react';
import { motion } from 'motion/react';
import { Brand } from '@/layouts/Brand';

export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }} className="w-full max-w-[380px]">
        <div className="mb-6 flex justify-center">
          <Brand />
        </div>
        <div className="rounded-xl border border-line bg-white p-6 shadow-sm">
          <h1 className="text-base font-semibold tracking-tight">{title}</h1>
          <p className="mt-1 text-xs text-slate-500">{subtitle}</p>
          <div className="mt-5">{children}</div>
        </div>
        {footer && <div className="mt-4">{footer}</div>}
        <p className="mt-6 text-center text-[11px] text-slate-400">© {new Date().getFullYear()} PharmaCare · Frontend demo with mock authentication</p>
      </motion.div>
    </div>
  );
}
