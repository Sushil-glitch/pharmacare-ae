import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import type { Sale, Settings } from '@/types';
import { amountInWords, fmtDate, fmtDateTime, money, round2 } from '@/utils/format';
import { cn } from '@/utils/cn';

export type InvoiceFormat = 'a4' | 'thermal';

const unitShort = { tablet: 'Tab', strip: 'Strip', box: 'Box' } as const;

function gstSummary(sale: Sale) {
  const m = new Map<number, { taxable: number; tax: number }>();
  sale.items.forEach((i) => {
    const r = m.get(i.gstRate) ?? { taxable: 0, tax: 0 };
    r.taxable = round2(r.taxable + i.taxable);
    r.tax = round2(r.tax + i.tax);
    m.set(i.gstRate, r);
  });
  return [...m.entries()].sort((a, b) => a[0] - b[0]);
}

export function InvoiceDoc({ sale, settings, format }: { sale: Sale; settings: Settings; format: InvoiceFormat }) {
  const p = settings.pharmacy;
  const paid = sale.payments.map((x) => `${x.mode.toUpperCase()} ${money(x.amount)}`).join(' + ');
  if (format === 'thermal')
    return (
      <div className="mx-auto w-[72mm] bg-white p-1 font-mono text-[10.5px] leading-[1.35] text-black">
        <div className="text-center">
          <div className="text-[13px] font-bold">{p.name}</div>
          <div>{p.address}, {p.city}</div>
          <div>Ph: {p.phone}</div>
          <div>GSTIN: {p.gstin}</div>
          <div>DL: {p.drugLicence}</div>
        </div>
        <div className="my-1 border-t border-dashed border-black" />
        <div className="text-center font-bold">TAX INVOICE</div>
        <div className="flex justify-between gap-2"><span>Bill: {sale.invoiceNo}</span></div>
        <div>{fmtDateTime(sale.date)}</div>
        <div className="truncate">Cust: {sale.customerName}{sale.customerPhone ? ` (${sale.customerPhone})` : ''}</div>
        {sale.doctorName && <div className="truncate">Doctor: {sale.doctorName}</div>}
        <div className="my-1 border-t border-dashed border-black" />
        {sale.items.map((i, k) => (
          <div key={k} className="mb-0.5">
            <div className="truncate font-semibold">{i.name}</div>
            <div className="flex justify-between gap-2">
              <span className="truncate">
                {i.qty} {unitShort[i.unit]}
                {settings.invoice.showBatch ? ` · ${i.allocations.map((a) => a.batchNo).join(',')}` : ''} · {i.gstRate}%
              </span>
              <span className="shrink-0">{money(i.net)}</span>
            </div>
          </div>
        ))}
        <div className="my-1 border-t border-dashed border-black" />
        {[
          ['Gross', money(sale.gross)],
          ['Discount', `-${money(sale.itemDiscount + sale.billDiscount)}`],
          ['Taxable', money(sale.taxable)],
          ['CGST', money(sale.cgst)],
          ['SGST', money(sale.sgst)],
          ['Round off', money(sale.roundOff)],
        ].map(([k, v]) => (
          <div key={k} className="flex justify-between"><span>{k}</span><span>{v}</span></div>
        ))}
        <div className="mt-0.5 flex justify-between border-t border-black pt-0.5 text-[13px] font-bold"><span>TOTAL</span><span>{money(sale.total)}</span></div>
        <div className="mt-1">Paid: {paid}</div>
        {sale.change > 0 && <div>Change: {money(sale.change)}</div>}
        <div className="my-1 border-t border-dashed border-black" />
        <div className="text-center">{settings.invoice.footerNote}</div>
        <div className="mt-1 text-center">Thank you! Get well soon.</div>
      </div>
    );

  return (
    <div className="mx-auto w-full max-w-[190mm] bg-white text-[11px] leading-[1.45] text-slate-900">
      <div className="flex items-start justify-between gap-6 border-b-2 border-slate-900 pb-3">
        <div className="min-w-0">
          <div className="text-[18px] font-bold tracking-tight">{p.name}</div>
          <div>{p.address}, {p.city}, {p.state} – {p.pincode}</div>
          <div>Phone: {p.phone} · {p.email}</div>
          <div>GSTIN: <b>{p.gstin}</b> · Drug Licence: {p.drugLicence}</div>
        </div>
        <div className="shrink-0 text-right">
          <div className="text-[14px] font-bold uppercase tracking-wide">Tax Invoice</div>
          <div>No: <b>{sale.invoiceNo}</b></div>
          <div>Date: {fmtDateTime(sale.date)}</div>
          {sale.status !== 'paid' && <div className="mt-0.5 font-semibold uppercase">{sale.status.replace('_', ' ')}</div>}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-6 border-b border-slate-300 py-2.5">
        <div className="min-w-0">
          <div className="text-[10px] font-semibold uppercase text-slate-500">Billed to</div>
          <div className="font-semibold">{sale.customerName}</div>
          {sale.customerPhone && <div>Phone: {sale.customerPhone}</div>}
        </div>
        <div className="min-w-0">
          <div className="text-[10px] font-semibold uppercase text-slate-500">Prescription</div>
          <div>{sale.doctorName ? `Doctor: ${sale.doctorName}` : 'Not applicable'}</div>
          <div>Cashier: {sale.cashier}</div>
        </div>
      </div>
      <table className="mt-2 w-full border-collapse">
        <thead>
          <tr className="border-b border-slate-400 text-left text-[10px] uppercase text-slate-600">
            <th className="py-1 pr-1">#</th>
            <th className="py-1 pr-1">Item</th>
            {settings.invoice.showHsn && <th className="py-1 pr-1">HSN</th>}
            {settings.invoice.showBatch && <th className="py-1 pr-1">Batch / Exp</th>}
            <th className="py-1 pr-1 text-right">Qty</th>
            <th className="py-1 pr-1 text-right">MRP</th>
            <th className="py-1 pr-1 text-right">Disc</th>
            <th className="py-1 pr-1 text-right">GST</th>
            <th className="py-1 text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {sale.items.map((i, k) => (
            <tr key={k} className="border-b border-slate-200 align-top">
              <td className="py-1 pr-1">{k + 1}</td>
              <td className="py-1 pr-1"><div className="font-medium">{i.name}</div>{i.schedule !== 'OTC' && <div className="text-[9px] text-slate-500">Schedule {i.schedule}</div>}</td>
              {settings.invoice.showHsn && <td className="py-1 pr-1">{i.hsn}</td>}
              {settings.invoice.showBatch && <td className="py-1 pr-1">{i.allocations.map((a) => <div key={a.batchId}>{a.batchNo} · {fmtDate(a.expiryDate).slice(3)}</div>)}</td>}
              <td className="py-1 pr-1 text-right">{i.qty} {unitShort[i.unit]}</td>
              <td className="py-1 pr-1 text-right">{money(i.mrp)}</td>
              <td className="py-1 pr-1 text-right">{i.discount ? money(i.discount) : '—'}</td>
              <td className="py-1 pr-1 text-right">{i.gstRate}%</td>
              <td className="py-1 text-right font-medium">{money(i.net)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-3 grid grid-cols-[1fr_220px] gap-6">
        <div className="min-w-0">
          <table className="w-full max-w-[320px] border-collapse text-[10px]">
            <thead>
              <tr className="border-b border-slate-300 text-left uppercase text-slate-500">
                <th className="py-0.5">GST</th><th className="py-0.5 text-right">Taxable</th><th className="py-0.5 text-right">CGST</th><th className="py-0.5 text-right">SGST</th>
              </tr>
            </thead>
            <tbody>
              {gstSummary(sale).map(([rate, v]) => (
                <tr key={rate} className="border-b border-slate-100">
                  <td className="py-0.5">{rate}%</td><td className="py-0.5 text-right">{money(v.taxable)}</td><td className="py-0.5 text-right">{money(v.tax / 2)}</td><td className="py-0.5 text-right">{money(v.tax / 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-2"><span className="text-slate-500">Amount in words: </span><b>{amountInWords(sale.total)}</b></div>
          <div className="mt-1"><span className="text-slate-500">Payment: </span>{paid}{sale.change > 0 ? ` · Change ${money(sale.change)}` : ''}</div>
        </div>
        <div>
          {[
            ['Gross amount', money(sale.gross)],
            ['Item discount', `− ${money(sale.itemDiscount)}`],
            ['Bill discount', `− ${money(sale.billDiscount)}`],
            ['Taxable value', money(sale.taxable)],
            ['CGST', money(sale.cgst)],
            ['SGST', money(sale.sgst)],
            ['Round off', money(sale.roundOff)],
          ].map(([k, v]) => (
            <div key={k} className="flex justify-between py-px"><span className="text-slate-600">{k}</span><span>{v}</span></div>
          ))}
          <div className="mt-1 flex justify-between border-t-2 border-slate-900 pt-1 text-[14px] font-bold"><span>Total</span><span>{money(sale.total)}</span></div>
        </div>
      </div>
      <div className="mt-8 flex items-end justify-between gap-6 border-t border-slate-300 pt-2 text-[10px] text-slate-600">
        <div className="max-w-[60%]">{settings.invoice.footerNote}</div>
        <div className="text-right">
          <div className="mb-6">For {p.name}</div>
          <div className="border-t border-slate-400 pt-0.5">{p.pharmacistInCharge}</div>
        </div>
      </div>
    </div>
  );
}

/** Renders the invoice into a print-only root and opens the browser print dialog (Save as PDF supported). */
export function printInvoice(sale: Sale, settings: Settings, format: InvoiceFormat) {
  let host = document.getElementById('print-root');
  if (!host) {
    host = document.createElement('div');
    host.id = 'print-root';
    document.body.appendChild(host);
  }
  const style = document.createElement('style');
  style.textContent = format === 'thermal' ? '@page { size: 80mm auto; margin: 3mm; }' : '@page { size: A4; margin: 12mm; }';
  document.head.appendChild(style);
  const root = createRoot(host);
  flushSync(() => root.render(<InvoiceDoc sale={sale} settings={settings} format={format} />));
  const prevTitle = document.title;
  document.title = `Invoice ${sale.invoiceNo.replace(/\//g, '-')}`;
  const cleanup = () => {
    root.unmount();
    style.remove();
    document.title = prevTitle;
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  setTimeout(() => window.print(), 50);
}

export const InvoicePreviewFrame = ({ children, format }: { children: React.ReactNode; format: InvoiceFormat }) => (
  <div className="overflow-x-auto rounded-md bg-slate-100 p-4">
    <div className={cn('mx-auto bg-white shadow-sm ring-1 ring-slate-200', format === 'thermal' ? 'w-[80mm] p-2' : 'min-w-[680px] max-w-[210mm] p-8')}>{children}</div>
  </div>
);
