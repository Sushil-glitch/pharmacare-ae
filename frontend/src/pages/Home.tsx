import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  ArrowRight, BadgeCheck, Building2, CalendarClock, Check, FileCheck2, FileText, Mail, MapPin, Menu, PackagePlus,
  Phone, ReceiptText, ScanBarcode, ShieldCheck, UserCog, UserRound, Users, X,
} from 'lucide-react';
import { useAuth } from '@/store/auth';
import { useDb } from '@/store/db';
import { Brand } from '@/layouts/Brand';
import { Button } from '@/components/ui';
import { cn } from '@/utils/cn';
import { compactMoney, fmtNum } from '@/utils/format';
import { salesInRange, saleNet } from '@/features/reports/metrics';
import { isoDate, today } from '@/utils/date';

const reveal = {
  initial: { opacity: 0, y: 12 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: '-60px' },
  transition: { duration: 0.4, ease: [0.2, 0.8, 0.2, 1] as const },
};

const Container = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div className={cn('mx-auto w-full max-w-[1180px] px-5 sm:px-8', className)}>{children}</div>
);

const Eyebrow = ({ children }: { children: ReactNode }) => (
  <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-primary">{children}</div>
);

const NAV = [
  { href: '#features', label: 'Features' },
  { href: '#workflow', label: 'Workflow' },
  { href: '#roles', label: 'Roles' },
  { href: '#contact', label: 'Contact' },
];

const GROUPS = [
  {
    title: 'At the counter',
    items: [
      { icon: ScanBarcode, title: 'Keyboard-first POS', text: 'Search or scan, set quantity, collect payment — without touching the mouse.' },
      { icon: ReceiptText, title: 'Tablet, strip or box', text: 'Unit conversion from pack size, line and bill discounts, round-off handled.' },
      { icon: FileCheck2, title: 'Prescription gate', text: 'Schedule H, H1 and X items stay locked until a pharmacist verifies the Rx.' },
    ],
  },
  {
    title: 'In the stockroom',
    items: [
      { icon: CalendarClock, title: 'FEFO batches', text: 'Earliest-expiring stock is billed first; expired and near-expiry batches are blocked.' },
      { icon: PackagePlus, title: 'Purchase to shelf', text: 'Supplier invoices add batches, free goods and costs to inventory in one step.' },
      { icon: ShieldCheck, title: 'Quarantine & returns', text: 'Isolate expired stock, return it to suppliers, and record write-off losses.' },
    ],
  },
  {
    title: 'In the back office',
    items: [
      { icon: FileText, title: 'GST-ready invoices', text: 'HSN, CGST/SGST split and amount in words on A4 or 80mm thermal paper.' },
      { icon: Building2, title: 'Dues & credit', text: 'Track supplier outstanding, customer credit limits and every payment.' },
      { icon: BadgeCheck, title: 'Reports & audit', text: 'Profit, GST, stock valuation and expiry losses, with a full audit trail.' },
    ],
  },
];

const STEPS = [
  { title: 'Supplier', text: 'Verified distributor with GSTIN and drug licence.' },
  { title: 'Purchase', text: 'Invoice recorded, batches and costs captured.' },
  { title: 'Inventory', text: 'Stock held batch-wise and sorted by expiry.' },
  { title: 'Prescription', text: 'Scheduled drugs verified by the pharmacist.' },
  { title: 'Billing', text: 'FEFO allocation, GST and payment at the counter.' },
  { title: 'Reports', text: 'Sales, margins, tax and losses — always current.' },
];

const ROLES = [
  { icon: UserCog, role: 'Admin', text: 'Full control of settings, staff, permissions and finance.', perms: ['Staff & roles', 'Reports & audit logs', 'Pharmacy & GST settings'] },
  { icon: BadgeCheck, role: 'Pharmacist', text: 'Owns clinical checks and stock decisions.', perms: ['Verify prescriptions', 'Approve returns', 'Purchases & expiry'] },
  { icon: UserRound, role: 'Cashier', text: 'Fast, focused billing with only what the counter needs.', perms: ['POS billing', 'Customers', 'Raise returns'] },
];

function ProductPreview() {
  const rows = [
    { name: 'Dolo 650', sub: 'Paracetamol 650mg · OTC', batch: 'MI0152', exp: 'Dec 26', qty: '2 strips', amt: '₹67.20' },
    { name: 'Augmentin 625 Duo', sub: 'Amoxicillin + Clav. · Sch. H', batch: 'GS0118', exp: 'Aug 27', qty: '1 strip', amt: '₹223.40', rx: true },
    { name: 'Shelcal 500', sub: 'Calcium + D3 · OTC', batch: 'TO0141', exp: 'Mar 28', qty: '1 strip', amt: '₹118.00' },
  ];
  return (
    <div>
      <div className="overflow-hidden rounded-xl border border-line bg-white shadow-[0_1px_2px_rgba(15,23,42,.04),0_12px_32px_-12px_rgba(15,23,42,.18)]">
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2 text-[13px] font-medium"><ScanBarcode className="h-4 w-4 shrink-0 text-primary" /><span className="truncate">POS Billing · Counter 1</span></div>
          <span className="shrink-0 rounded bg-primary-50 px-1.5 py-0.5 text-[10px] font-semibold text-primary-800 ring-1 ring-inset ring-primary-200">FEFO auto</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-[12px]">
            <thead className="bg-slate-50 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              <tr><th className="px-4 py-2 text-left">Medicine</th><th className="px-2 py-2 text-left max-sm:hidden">Batch</th><th className="px-2 py-2 text-right">Qty</th><th className="px-4 py-2 text-right">Amount</th></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.name} className="border-t border-line">
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-1.5"><span className="truncate font-medium text-ink">{r.name}</span>{r.rx && <span className="shrink-0 rounded bg-amber-50 px-1 text-[10px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">Rx</span>}</div>
                    <div className="truncate text-[11px] text-slate-500">{r.sub}</div>
                  </td>
                  <td className="px-2 py-2.5 text-slate-600 max-sm:hidden"><div className="tabular">{r.batch}</div><div className="text-[11px] text-slate-400">exp {r.exp}</div></td>
                  <td className="whitespace-nowrap px-2 py-2.5 text-right tabular text-slate-600">{r.qty}</td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-right font-medium tabular">{r.amt}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="grid grid-cols-1 border-t border-line sm:grid-cols-[1fr_auto]">
          <div className="space-y-1 px-4 py-3 text-[11px] text-slate-500">
            <div className="flex items-center gap-1.5 text-emerald-700"><Check className="h-3.5 w-3.5" /> RX-0107 verified by Dr. Meera Iyer</div>
            <div className="tabular">Taxable ₹365.71 · CGST ₹21.94 · SGST ₹21.95</div>
          </div>
          <div className="flex items-center justify-between gap-4 border-t border-line px-4 py-3 sm:border-l sm:border-t-0">
            <div><div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Total</div><div className="text-lg font-semibold tabular">₹409.00</div></div>
            <span className="rounded-md bg-primary px-3 py-2 text-[12px] font-medium text-white">Collect · F9</span>
          </div>
        </div>
      </div>
      <div className="mt-3 inline-flex rounded-lg border border-line bg-white px-3 py-2">
        <div className="flex items-center gap-2 text-[12px]"><CalendarClock className="h-4 w-4 text-amber-600" /><span className="font-medium">3 batches expire in 30 days</span></div>
      </div>
    </div>
  );
}

export default function Home() {
  const user = useAuth((s) => s.user);
  const settings = useDb((s) => s.settings);
  const medicines = useDb((s) => s.medicines);
  const batches = useDb((s) => s.batches);
  const sales = useDb((s) => s.sales);
  const [menu, setMenu] = useState(false);

  const stats = useMemo(() => {
    const d = new Date();
    const month = salesInRange(sales, isoDate(new Date(d.getFullYear(), d.getMonth(), 1, 12)), today());
    return [
      { label: 'Medicines in catalogue', value: fmtNum(medicines.filter((m) => m.active).length) },
      { label: 'Batches in stock', value: fmtNum(batches.filter((b) => b.status === 'active' && b.quantity > 0).length) },
      { label: 'Invoices this month', value: fmtNum(month.length) },
      { label: 'Sales this month', value: compactMoney(month.reduce((a, s) => a + saleNet(s), 0)) },
    ];
  }, [medicines, batches, sales]);

  const first = user ? (user.name.startsWith('Dr.') ? user.name : user.name.split(' ')[0]) : '';
  const primaryCta = user ? (
    <Link to="/app"><Button variant="primary" size="md" className="h-10 px-4">Open dashboard <ArrowRight className="h-4 w-4" /></Button></Link>
  ) : (
    <Link to="/login"><Button variant="primary" size="md" className="h-10 px-4">Sign in to console <ArrowRight className="h-4 w-4" /></Button></Link>
  );
  const p = settings.pharmacy;

  return (
    <div className="min-h-screen overflow-x-clip bg-white text-ink">
      {/* Top bar */}
      <header className="sticky top-0 z-40 border-b border-line bg-white/90 backdrop-blur">
        <Container className="flex h-16 items-center gap-6">
          <Brand />
          <nav className="hidden flex-1 items-center justify-center gap-1 md:flex" aria-label="Sections">
            {NAV.map((n) => <a key={n.href} href={n.href} className="rounded-md px-3 py-1.5 text-[13px] font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-ink">{n.label}</a>)}
          </nav>
          <div className="ml-auto flex items-center gap-3 md:ml-0">
            {user && <span className="hidden text-[13px] text-slate-500 lg:inline">Hi, {first}</span>}
            <span className="hidden sm:block">{primaryCta}</span>
            <button className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 md:hidden" onClick={() => setMenu((m) => !m)} aria-label="Toggle menu" aria-expanded={menu}>
              {menu ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </Container>
        {menu && (
          <div className="border-t border-line bg-white md:hidden">
            <Container className="flex flex-col gap-1 py-3">
              {NAV.map((n) => <a key={n.href} href={n.href} onClick={() => setMenu(false)} className="rounded-md px-2 py-2 text-[14px] font-medium text-slate-700 hover:bg-slate-50">{n.label}</a>)}
              <div className="pt-2">{primaryCta}</div>
            </Container>
          </div>
        )}
      </header>

      <main>
        {/* Hero */}
        <section className="border-b border-line">
          <Container className="grid items-center gap-12 py-16 lg:grid-cols-[1fr_1.05fr] lg:py-24">
            <motion.div className="min-w-0" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
              <Eyebrow>Pharmacy management & billing</Eyebrow>
              <h1 className="mt-4 max-w-[17ch] text-[34px] font-semibold leading-[1.15] tracking-tight sm:text-[42px]">
                Run the counter, the shelf and the books from one place.
              </h1>
              <p className="mt-4 max-w-[52ch] text-[15px] leading-7 text-slate-600">
                PharmaCare bills by FEFO batch, enforces Schedule H prescriptions and prints GST invoices — built around how Indian retail pharmacies actually work.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                {primaryCta}
                <a href="#features"><Button size="md" className="h-10 px-4">See what it does</Button></a>
              </div>
              <ul className="mt-10 grid max-w-md grid-cols-1 gap-x-6 sm:grid-cols-2 gap-y-2.5 text-[13px] text-slate-600">
                {['GST invoices, A4 & 80mm', 'Schedule H / H1 / X checks', 'FEFO batch allocation', 'Role-based access'].map((t) => (
                  <li key={t} className="flex items-center gap-2"><Check className="h-3.5 w-3.5 shrink-0 text-primary" /><span className="truncate">{t}</span></li>
                ))}
              </ul>
            </motion.div>
            <motion.div className="min-w-0" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.1 }}>
              <ProductPreview />
            </motion.div>
          </Container>
        </section>

        {/* Live stats (signed-in only) */}
        {user && (
          <section className="border-b border-line bg-bg">
            <Container className="grid grid-cols-2 lg:grid-cols-4">
              {stats.map((s, i) => (
                <div key={s.label} className={cn('min-w-0 py-6 pr-4', i % 2 === 1 && 'pl-6 max-lg:border-l max-lg:border-line', i > 0 && 'lg:border-l lg:border-line lg:pl-6', i > 1 && 'max-lg:border-t max-lg:border-line')}>
                  <div className="truncate text-[12px] text-slate-500">{s.label}</div>
                  <div className="mt-1 truncate text-2xl font-semibold tabular">{s.value}</div>
                </div>
              ))}
            </Container>
          </section>
        )}

        {/* Features */}
        <section id="features" className="scroll-mt-16 py-20">
          <Container>
            <motion.div {...reveal} className="max-w-2xl">
              <Eyebrow>Features</Eyebrow>
              <h2 className="mt-3 text-[24px] font-semibold leading-tight tracking-tight sm:text-[26px]">Everything a pharmacy does in a day.</h2>
              <p className="mt-2 text-[15px] text-slate-600">Grouped by where the work happens, so each person sees what they need.</p>
            </motion.div>
            <div className="mt-12 grid gap-10 lg:grid-cols-3 lg:gap-0">
              {GROUPS.map((g, gi) => (
                <motion.div key={g.title} {...reveal} transition={{ ...reveal.transition, delay: gi * 0.06 }} className={cn('min-w-0', gi > 0 && 'lg:border-l lg:border-line lg:pl-8', gi < 2 && 'lg:pr-8')}>
                  <div className="text-[13px] font-semibold text-slate-500">{g.title}</div>
                  <ul className="mt-5 space-y-6">
                    {g.items.map((f) => (
                      <li key={f.title} className="flex gap-3">
                        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary-50 text-primary"><f.icon className="h-4 w-4" /></span>
                        <div className="min-w-0">
                          <div className="text-[14px] font-semibold">{f.title}</div>
                          <p className="mt-1 text-[13px] leading-6 text-slate-600">{f.text}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </motion.div>
              ))}
            </div>
          </Container>
        </section>

        {/* Workflow */}
        <section id="workflow" className="scroll-mt-16 border-y border-line bg-bg py-20">
          <Container>
            <motion.div {...reveal} className="max-w-2xl">
              <Eyebrow>Workflow</Eyebrow>
              <h2 className="mt-3 text-[24px] font-semibold leading-tight tracking-tight sm:text-[26px]">Traceable from supplier invoice to patient bill.</h2>
              <p className="mt-2 text-[15px] text-slate-600">Every unit sold points back to its batch, purchase and supplier.</p>
            </motion.div>
            <ol className="mt-12 grid grid-cols-1 gap-y-8 sm:grid-cols-2 lg:grid-cols-6 lg:gap-y-0">
              {STEPS.map((s, i) => (
                <motion.li key={s.title} {...reveal} transition={{ ...reveal.transition, delay: i * 0.05 }} className="relative min-w-0 pr-6">
                  <div className="flex items-center">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-[12px] font-semibold text-white">{i + 1}</span>
                    {i < STEPS.length - 1 && <span className="ml-3 hidden h-px flex-1 bg-slate-300 lg:block" />}
                  </div>
                  <div className="mt-4 text-[14px] font-semibold">{s.title}</div>
                  <p className="mt-1 text-[13px] leading-6 text-slate-600">{s.text}</p>
                </motion.li>
              ))}
            </ol>
          </Container>
        </section>

        {/* Roles */}
        <section id="roles" className="scroll-mt-16 py-20">
          <Container>
            <motion.div {...reveal} className="max-w-2xl">
              <Eyebrow>Roles</Eyebrow>
              <h2 className="mt-3 text-[24px] font-semibold leading-tight tracking-tight sm:text-[26px]">The right access for every person at the counter.</h2>
            </motion.div>
            <div className="mt-10 divide-y divide-line border-y border-line">
              {ROLES.map((r) => (
                <motion.div key={r.role} {...reveal} className="grid gap-4 py-6 md:grid-cols-[220px_1fr_auto] md:items-center md:gap-8">
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-600"><r.icon className="h-4 w-4" /></span>
                    <span className="text-[15px] font-semibold">{r.role}</span>
                  </div>
                  <p className="text-[14px] text-slate-600">{r.text}</p>
                  <ul className="flex flex-wrap gap-1.5">
                    {r.perms.map((x) => <li key={x} className="whitespace-nowrap rounded border border-line px-2 py-1 text-[12px] text-slate-600">{x}</li>)}
                  </ul>
                </motion.div>
              ))}
            </div>
          </Container>
        </section>

        {/* Contact + CTA */}
        <section id="contact" className="scroll-mt-16 border-t border-line bg-bg py-20">
          <Container className="grid gap-12 lg:grid-cols-2 [&>*]:min-w-0">
            <motion.div {...reveal}>
              <Eyebrow>Contact</Eyebrow>
              <h2 className="mt-3 text-[24px] font-semibold leading-tight tracking-tight sm:text-[26px]">{p.name}</h2>
              <p className="mt-2 text-[15px] text-slate-600">Licensed retail pharmacy · {p.pharmacistInCharge}</p>
              <ul className="mt-8 space-y-4 text-[14px]">
                <li className="flex gap-3"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" /><span className="min-w-0">{p.address}, {p.city}, {p.state} {p.pincode}</span></li>
                <li className="flex gap-3"><Phone className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" /><a href={`tel:${p.phone.replace(/\s/g, '')}`} className="hover:text-primary">{p.phone}</a></li>
                <li className="flex gap-3"><Mail className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" /><a href={`mailto:${p.email}`} className="break-all hover:text-primary">{p.email}</a></li>
              </ul>
              <dl className="mt-8 grid max-w-md grid-cols-1 gap-4 border-t border-line pt-6 text-[13px] sm:grid-cols-2">
                <div className="min-w-0"><dt className="text-slate-500">GSTIN</dt><dd className="mt-0.5 font-medium tabular">{p.gstin}</dd></div>
                <div className="min-w-0"><dt className="text-slate-500">Drug licence</dt><dd className="mt-0.5 break-words font-medium">{p.drugLicence}</dd></div>
              </dl>
            </motion.div>
            <motion.div {...reveal} className="self-start rounded-xl border border-line bg-white p-8">
              <Users className="h-5 w-5 text-primary" />
              <h3 className="mt-4 text-[18px] font-semibold leading-tight tracking-tight">{user ? `Welcome back, ${first}.` : 'Staff sign-in'}</h3>
              <p className="mt-2 text-[14px] leading-6 text-slate-600">
                {user ? 'Pick up where you left off — your bills, alerts and approvals are waiting.' : 'Admins, pharmacists and cashiers sign in with their staff account. Ask your administrator if you need access.'}
              </p>
              <div className="mt-6">{primaryCta}</div>
            </motion.div>
          </Container>
        </section>
      </main>

      <footer className="border-t border-line">
        <Container className="flex flex-col gap-4 py-8 text-[12px] text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3"><Brand /></div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            {NAV.map((n) => <a key={n.href} href={n.href} className="hover:text-ink">{n.label}</a>)}
          </div>
          <div className="sm:text-right">
            <div>© {new Date().getFullYear()} {p.name}</div>
            <div className="text-slate-400">Demo build · mock data</div>
          </div>
        </Container>
      </footer>
    </div>
  );
}
