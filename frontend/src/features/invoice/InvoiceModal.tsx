import { useState } from 'react';
import { Printer } from 'lucide-react';
import type { Sale } from '@/types';
import { useDb } from '@/store/db';
import { Button, Modal, Tabs } from '@/components/ui';
import { InvoiceDoc, InvoicePreviewFrame, printInvoice, type InvoiceFormat } from './Invoice';

export function InvoiceModal({ sale, onClose }: { sale: Sale | null; onClose: () => void }) {
  const settings = useDb((s) => s.settings);
  const [format, setFormat] = useState<InvoiceFormat>(settings.invoice.defaultFormat);
  return (
    <Modal
      open={!!sale}
      onClose={onClose}
      size="xl"
      title={sale ? `Invoice ${sale.invoiceNo}` : ''}
      description="Preview, print or save as PDF (choose “Save as PDF” in the print dialog)."
      footer={
        <>
          <Tabs className="mr-auto" value={format} onChange={setFormat} tabs={[{ value: 'a4', label: 'A4' }, { value: 'thermal', label: '80mm thermal' }]} />
          <Button onClick={onClose}>Close</Button>
          <Button variant="primary" icon={<Printer className="h-3.5 w-3.5" />} onClick={() => sale && printInvoice(sale, settings, format)}>
            Print / PDF
          </Button>
        </>
      }
    >
      {sale && (
        <InvoicePreviewFrame format={format}>
          <InvoiceDoc sale={sale} settings={settings} format={format} />
        </InvoicePreviewFrame>
      )}
    </Modal>
  );
}
