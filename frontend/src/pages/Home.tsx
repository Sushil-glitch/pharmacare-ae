import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  ArrowRight,
  BarChart3,
  CalendarClock,
  ClipboardCheck,
  FileText,
  Receipt,
  Search,
  ShoppingCart,
  Truck,
  Zap,
} from 'lucide-react';
import { Brand } from '@/layouts/Brand';
import { Badge, Button, Panel } from '@/components/ui';
import { useAuth } from '@/store/auth';
import { useDb } from '@/store/db';

const FEATURES = [
  {
    icon: Zap,
    title: 'Fast POS billing',
    desc: 'Sell by tablet, strip, or box with split payments and keyboard-first checkout.',
  },
  {
    icon: CalendarClock,
    title: 'Batch & expiry tracking (FEFO)',
    desc: 'Automatically allocate earliest-expiring stock first and block near-expiry batches.',
  },
  {
    icon: Receipt,
    title: 'GST-ready invoices',
    desc: 'Print A4 or thermal bills with HSN codes, CGST/SGST splits, and round-off.',
  },
  {
    icon: ClipboardCheck,
    title: 'Prescription verification',
    desc: 'Enforce Schedule H, H1, and X checks with pharmacist review before dispensing.',
  },
  {
    icon: Truck,
    title: 'Purchases & suppliers',
    desc: 'Record inward invoices, track free goods, manage supplier dues, and log returns.',
  },
  {
    icon: BarChart3,
    title: 'Reports & audit logs',
    desc: 'Monitor margins, GST summaries, stock valuation, and every staff action.',
  },
];

const WORKFLOW = ['Supplier', 'Purchase', 'Inventory', 'Prescription', 'Billing', 'Reports'];

const fadeUp = {
  initial: { opacity: 0, y: 12 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, amount: 0.2 },
  transition: { duration: 0.28, ease: 'easeOut' as const },
};

export default function Home() {
  const user = useAuth((s) => s.user);
  const medicines = useDb((s) => s.medicines);
  const batches = useDb((s) => s.batches);
  const sales = useDb((s) => s.sales);
  const pharmacy = useDb((s) => s.settings.pharmacy);

  const firstName = user
    ? user.name.split(' ')[0] === 'Dr.'
      ? user.name
      : user.name.split(' ')[0]
    : '';

  const activeBatches = batches.filter((b) => b.status === 'active' && b.quantity > 0).length;
  const monthPrefix = new Date().toISOString().slice(0, 7);
  const invoicesThisMonth = sales.filter((s) => s.date.startsWith(monthPrefix)).length;

  return (
    <div className="min-h-screen bg-bg text-ink">
      {/* Top bar */}
      <header className="sticky top-0 z-20 border-b border-line bg-surface/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/" className="shrink-0 rounded-md focus-visible:outline-primary">
            <Brand />
          </Link>

          <nav aria-label="Primary" className="hidden items-center gap-6 text-[13px] font-medium text-slate-600 sm:flex">
            <a href="#features" className="hover:text-ink transition-colors">Features</a>
            <a href="#workflow" className="hover:text-ink transition-colors">Workflow</a>
            <a href="#contact" className="hover:text-ink transition-colors">Contact</a>
          </nav>

          <div className="flex items-center gap-2.5">
            {user ? (
              <>
                <span className="hidden text-xs text-slate-500 sm:inline">Hi, {firstName}</span>
                <Link to="/app">
                  <Button variant="primary" size="sm">
                    Open dashboard
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
              </>
            ) : (
              <Link to="/login">
                <Button variant="primary" size="sm">
                  Sign in
                </Button>
              </Link>
            )}
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
          <div className="grid items-center gap-8 lg:grid-cols-12">
            <motion.div {...fadeUp} className="space-y-4 lg:col-span-6">
              <Badge tone="primary">Retail &amp; Clinical Pharmacy</Badge>
              <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
                Pharmacy billing, inventory and compliance in one console.
              </h1>
              <p className="text-sm text-slate-600">
                Built for Indian retail pharmacies with FEFO batch allocation, Schedule H/H1/X checks, and GST invoicing.
              </p>
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                {user ? (
                  <Link to="/app">
                    <Button variant="primary" size="md">
                      Open dashboard
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </Link>
                ) : (
                  <Link to="/login">
                    <Button variant="primary" size="md">
                      Sign in
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </Link>
                )}
                <a href="#features">
                  <Button variant="secondary" size="md">
                    View features
                  </Button>
                </a>
              </div>
            </motion.div>

            {/* Real POS preview built from existing UI components */}
            <motion.div {...fadeUp} className="lg:col-span-6">
              <Panel className="overflow-hidden shadow-sm">
                <div className="flex items-center justify-between border-b border-line bg-slate-50 px-3.5 py-2">
                  <div className="flex items-center gap-2">
                    <ShoppingCart className="h-3.5 w-3.5 text-primary" />
                    <span className="text-xs font-semibold text-ink">POS Billing</span>
                  </div>
                  <Badge tone="success">FEFO Active</Badge>
                </div>

                <div className="space-y-3 p-3.5">
                  <div className="flex items-center gap-2 rounded-md border border-line bg-bg px-2.5 py-1.5 text-xs text-slate-500">
                    <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span className="truncate">Search medicine, generic, or scan barcode…</span>
                  </div>

                  <div className="overflow-x-auto rounded-md border border-line">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-[11px] font-medium text-slate-500">
                        <tr>
                          <th className="px-2.5 py-1.5">Item</th>
                          <th className="px-2.5 py-1.5">Batch</th>
                          <th className="px-2.5 py-1.5 text-right">Qty</th>
                          <th className="px-2.5 py-1.5 text-right">Net</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        <tr>
                          <td className="px-2.5 py-2">
                            <div className="font-medium text-ink">Dolo 650mg</div>
                            <div className="text-[11px] text-slate-500">OTC · Strip (15 tab)</div>
                          </td>
                          <td className="px-2.5 py-2 font-mono text-[11px] text-slate-600">DL-2409</td>
                          <td className="px-2.5 py-2 text-right tabular-nums">2</td>
                          <td className="px-2.5 py-2 text-right font-medium tabular-nums">₹64.00</td>
                        </tr>
                        <tr>
                          <td className="px-2.5 py-2">
                            <div className="flex items-center gap-1.5 font-medium text-ink">
                              <span>Augmentin 625 Duo</span>
                              <Badge tone="warning">H</Badge>
                            </div>
                            <div className="text-[11px] text-slate-500">Rx Verified · Strip (10 tab)</div>
                          </td>
                          <td className="px-2.5 py-2 font-mono text-[11px] text-slate-600">AG-1182</td>
                          <td className="px-2.5 py-2 text-right tabular-nums">1</td>
                          <td className="px-2.5 py-2 text-right font-medium tabular-nums">₹201.00</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5">
                    <div className="text-xs text-slate-500">
                      CGST + SGST (12% incl.) · <span className="font-semibold text-ink tabular-nums">Total ₹265.00</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Badge tone="neutral">
                        <FileText className="mr-1 inline h-3 w-3" />
                        A4 / Thermal
                      </Badge>
                      <span className="rounded-md bg-primary px-2.5 py-1 text-[11px] font-medium text-white">
                        Complete Sale
                      </span>
                    </div>
                  </div>
                </div>
              </Panel>
            </motion.div>
          </div>
        </section>

        {/* Stats strip (only when signed in) */}
        {user && (
          <section className="border-y border-line bg-surface">
            <div className="mx-auto grid max-w-6xl grid-cols-1 divide-y divide-line px-4 sm:grid-cols-3 sm:divide-x sm:divide-y-0 sm:px-6">
              <div className="py-4 sm:pr-6">
                <div className="text-xs text-slate-500">Catalog medicines</div>
                <div className="mt-0.5 text-xl font-semibold tabular-nums text-ink">{medicines.length}</div>
              </div>
              <div className="py-4 sm:px-6">
                <div className="text-xs text-slate-500">Active batches in stock</div>
                <div className="mt-0.5 text-xl font-semibold tabular-nums text-ink">{activeBatches}</div>
              </div>
              <div className="py-4 sm:pl-6">
                <div className="text-xs text-slate-500">Invoices this month</div>
                <div className="mt-0.5 text-xl font-semibold tabular-nums text-ink">{invoicesThisMonth}</div>
              </div>
            </div>
          </section>
        )}

        {/* Features */}
        <section id="features" className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
          <motion.div {...fadeUp} className="mb-6">
            <h2 className="text-lg font-semibold tracking-tight text-ink">Core capabilities</h2>
            <p className="mt-1 text-xs text-slate-500">Everything needed for daily counter operations and compliance.</p>
          </motion.div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => {
              const Icon = f.icon;
              return (
                <motion.div key={f.title} {...fadeUp}>
                  <Panel className="h-full p-4">
                    <div className="mb-2.5 flex h-8 w-8 items-center justify-center rounded-md bg-primary-50 text-primary">
                      <Icon className="h-4 w-4" />
                    </div>
                    <h3 className="text-[13px] font-semibold text-ink">{f.title}</h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">{f.desc}</p>
                  </Panel>
                </motion.div>
              );
            })}
          </div>
        </section>

        {/* Workflow */}
        <section id="workflow" className="border-t border-line bg-surface py-12">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <motion.div {...fadeUp} className="mb-5">
              <h2 className="text-lg font-semibold tracking-tight text-ink">End-to-end workflow</h2>
              <p className="mt-1 text-xs text-slate-500">Every stock unit is traceable from supplier invoice to patient bill.</p>
            </motion.div>

            <motion.div {...fadeUp} className="flex flex-wrap items-center gap-2">
              {WORKFLOW.map((step, i) => (
                <div key={step} className="flex items-center gap-2">
                  <div className="flex items-center gap-2 rounded-md border border-line bg-bg px-3 py-2 text-xs font-medium text-ink">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary-50 text-[11px] font-semibold text-primary">
                      {i + 1}
                    </span>
                    <span>{step}</span>
                  </div>
                  {i < WORKFLOW.length - 1 && (
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
                  )}
                </div>
              ))}
            </motion.div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer id="contact" className="border-t border-line bg-bg">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-8 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="space-y-1">
            <div className="font-semibold text-ink">{pharmacy.name || 'PharmaCare'}</div>
            {(pharmacy.address || pharmacy.city) && (
              <div>{[pharmacy.address, pharmacy.city, pharmacy.state, pharmacy.pincode].filter(Boolean).join(', ')}</div>
            )}
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {pharmacy.gstin && <span>GSTIN: {pharmacy.gstin}</span>}
              {pharmacy.drugLicence && <span>Drug Licence: {pharmacy.drugLicence}</span>}
            </div>
          </div>

          <div className="space-y-1 sm:text-right">
            <div>&copy; {new Date().getFullYear()} {pharmacy.name || 'PharmaCare'}. All rights reserved.</div>
            <div className="text-[11px] text-slate-400">Demo build — mock data</div>
          </div>
        </div>
      </footer>
    </div>
  );
}
