import { useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import * as pdfjsLib from 'pdfjs-dist';
import { Download, FileSpreadsheet, FileText, Upload } from 'lucide-react';
import type { DosageForm, GstRate, Medicine, Schedule } from '@/types';
import { Alert, Badge, Button, Modal } from '@/components/ui';
import { medicineService } from '@/services';
import { errorMessage } from '@/services/client';
import { useDb } from '@/store/db';
import { toast } from '@/store/ui';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

type ImportItem = Omit<Medicine, 'id' | 'createdAt'> & {
  openingStrips?: number;
  batchNo?: string;
  expiryDate?: string;
  purchasePrice?: number;
};

interface ParsedRow {
  rowNum: number;
  item: ImportItem;
  error?: string;
}

const VALID_FORMS: DosageForm[] = ['Tablet', 'Capsule', 'Syrup', 'Injection', 'Ointment', 'Drops', 'Inhaler', 'Powder'];
const VALID_SCHEDULES: Schedule[] = ['OTC', 'H', 'H1', 'X'];
const VALID_GST: GstRate[] = [0, 5, 12, 18];

function normalizeKey(k: string) {
  return k.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function getField(obj: Record<string, unknown>, aliases: string[]): string {
  for (const [k, v] of Object.entries(obj)) {
    if (aliases.includes(normalizeKey(k)) && v !== undefined && v !== null) {
      return String(v).trim();
    }
  }
  return '';
}

function normalizeDate(raw: string): string | undefined {
  const s = raw.trim();
  if (!s) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  if (/^\d{4}-\d{2}$/.test(s)) return `${s}-28`;
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  const my = s.match(/^(\d{1,2})[\/\-](\d{2,4})$/);
  if (my) {
    const yr = my[2].length === 2 ? `20${my[2]}` : my[2];
    return `${yr}-${my[1].padStart(2, '0')}-28`;
  }
  return undefined;
}

function buildRow(raw: Record<string, unknown>, idx: number, defaultGst: GstRate): ParsedRow {
  const name = getField(raw, ['name', 'brandname', 'medicinename', 'medicine', 'item', 'product']);
  const genericName = getField(raw, ['genericname', 'generic', 'composition', 'salt']) || name;
  const manufacturer = getField(raw, ['manufacturer', 'company', 'mfg', 'brand']) || 'Generic';
  const category = getField(raw, ['category', 'cat', 'group']) || 'General';
  const formRaw = getField(raw, ['form', 'dosageform', 'type']);
  const form = VALID_FORMS.find((f) => f.toLowerCase() === formRaw.toLowerCase()) ?? 'Tablet';
  const hsn = getField(raw, ['hsn', 'hsncode']).replace(/\D/g, '') || '30049099';
  const barcode =
    getField(raw, ['barcode', 'ean', 'code']).replace(/\D/g, '') ||
    `890${String(Date.now()).slice(-7)}${String(idx + 1).padStart(3, '0')}`;
  const mrpRaw = Number(getField(raw, ['mrp', 'price', 'rate']).replace(/[^0-9.]/g, ''));
  const gstRaw = Number(getField(raw, ['gstrate', 'gst', 'tax']).replace(/[^0-9.]/g, ''));
  const gstRate = (VALID_GST.includes(gstRaw as GstRate) ? gstRaw : defaultGst) as GstRate;
  const unitsPerStrip = Math.max(1, Math.round(Number(getField(raw, ['unitsperstrip', 'units', 'pack'])) || 10));
  const stripsPerBox = Math.max(1, Math.round(Number(getField(raw, ['stripsperbox', 'box'])) || 10));
  const schedRaw = getField(raw, ['schedule', 'rx', 'class']).toUpperCase();
  const schedule = VALID_SCHEDULES.includes(schedRaw as Schedule) ? (schedRaw as Schedule) : 'OTC';
  const reorderLevel = Math.max(0, Math.round(Number(getField(raw, ['reorderlevel', 'reorder', 'minstock'])) || 50));
  const rack = getField(raw, ['rack', 'location', 'shelf']) || undefined;
  const rawQtyField = getField(raw, ['openingstrips', 'openingstock', 'stock', 'qty', 'quantity']);
  const parsedQty = Number(rawQtyField.replace(/[^0-9.]/g, ''));
  const openingStrips = rawQtyField !== '' && Number.isFinite(parsedQty) ? Math.max(0, Math.round(parsedQty)) : undefined;
  const batchNo = getField(raw, ['batchno', 'batch']) || undefined;
  const expiryDate = normalizeDate(getField(raw, ['expirydate', 'expiry', 'exp']));
  const purchasePriceRaw = Number(getField(raw, ['purchaseprice', 'cost', 'ptr']).replace(/[^0-9.]/g, ''));
  const purchasePrice = Number.isFinite(purchasePriceRaw) && purchasePriceRaw > 0 ? purchasePriceRaw : undefined;

  let error: string | undefined;
  if (!name || name.length < 2) error = 'Missing medicine name';
  else if (!Number.isFinite(mrpRaw) || mrpRaw <= 0) error = 'Invalid MRP';

  return {
    rowNum: idx + 1,
    item: {
      name,
      genericName,
      manufacturer,
      category,
      form,
      hsn: hsn.length >= 4 ? hsn.slice(0, 8) : '30049099',
      barcode,
      mrp: Number.isFinite(mrpRaw) ? Math.round(mrpRaw * 100) / 100 : 0,
      gstRate,
      unitsPerStrip,
      stripsPerBox,
      schedule,
      reorderLevel,
      rack,
      active: true,
      openingStrips,
      batchNo,
      expiryDate,
      purchasePrice,
    },
    error,
  };
}

async function parseExcelFile(file: File, defaultGst: GstRate): Promise<ParsedRow[]> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  if (!sheet) return [];
  const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  return json.map((row, idx) => buildRow(row, idx, defaultGst));
}

async function parsePdfFile(file: File, defaultGst: GstRate): Promise<ParsedRow[]> {
  const buf = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
  const lines: string[] = [];

  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const byY = new Map<number, { x: number; text: string }[]>();

    for (const item of content.items) {
      if (!('str' in item) || !item.str.trim()) continue;
      const y = Math.round(item.transform[5] / 4) * 4;
      const x = item.transform[4];
      const arr = byY.get(y) ?? [];
      arr.push({ x, text: item.str.trim() });
      byY.set(y, arr);
    }

    const sortedYs = Array.from(byY.keys()).sort((a, b) => b - a);
    for (const y of sortedYs) {
      const cells = (byY.get(y) ?? []).sort((a, b) => a.x - b.x).map((c) => c.text);
      lines.push(cells.join('\t'));
    }
  }

  if (lines.length === 0) return [];
  const splitLine = (l: string) =>
    l.includes('\t') ? l.split('\t').map((s) => s.trim()) : l.split(/\s{2,}|[|,;]/).map((s) => s.trim());

  const headerIdx = lines.slice(0, 10).findIndex((l) =>
    splitLine(l).some((c) => ['name', 'brandname', 'medicinename', 'medicine', 'mrp', 'generic', 'genericname'].includes(normalizeKey(c))),
  );
  const hasHeader = headerIdx >= 0;
  const headers = hasHeader
    ? splitLine(lines[headerIdx])
    : ['name', 'genericName', 'manufacturer', 'category', 'form', 'mrp', 'gstRate', 'schedule', 'openingStrips'];
  const dataLines = hasHeader ? lines.slice(headerIdx + 1) : lines;

  return dataLines
    .map(splitLine)
    .filter((cells) => cells.some((c) => c.length > 0))
    .map((cells, idx) => {
      const obj: Record<string, unknown> = {};
      headers.forEach((h, i) => {
        obj[h] = cells[i] ?? '';
      });
      return buildRow(obj, idx, defaultGst);
    });
}

function downloadTemplate() {
  const nextYear = new Date(Date.now() + 365 * 86_400_000).toISOString().slice(0, 10);
  const sample = [
    {
      name: 'Dolo 650mg',
      genericName: 'Paracetamol 650mg',
      manufacturer: 'Micro Labs',
      category: 'Analgesic',
      form: 'Tablet',
      hsn: '30049099',
      barcode: '8901234567890',
      mrp: 30,
      gstRate: 12,
      unitsPerStrip: 15,
      stripsPerBox: 10,
      schedule: 'OTC',
      reorderLevel: 100,
      rack: 'A-1',
      openingStrips: 20,
      batchNo: 'DL-2501',
      expiryDate: nextYear,
      purchasePrice: 21,
    },
  ];
  const ws = XLSX.utils.json_to_sheet(sample);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Medicines');
  XLSX.writeFile(wb, 'pharmacare-medicines-template.xlsx');
}

export function BulkImportModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const defaultGst = useDb((s) => s.settings.tax.defaultGstRate);
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<ParsedRow[]>([]);
  const [defaultOpening, setDefaultOpening] = useState(10);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);

  const validRows = rows.filter((r) => !r.error);
  const invalidRows = rows.filter((r) => r.error);

  const handleFile = async (file?: File) => {
    if (!file) return;
    setParsing(true);
    setFileName(file.name);
    try {
      const ext = file.name.split('.').pop()?.toLowerCase();
      const parsed =
        ext === 'pdf'
          ? await parsePdfFile(file, defaultGst)
          : await parseExcelFile(file, defaultGst);
      setRows(parsed);
      if (parsed.length === 0) {
        toast.info('No rows found', 'Check that the file has tabular medicine data.');
      }
    } catch (e) {
      toast.error('Could not read file', errorMessage(e));
      setRows([]);
    } finally {
      setParsing(false);
    }
  };

  const handleImport = async () => {
    if (validRows.length === 0) return;
    setImporting(true);
    try {
      const payload = validRows.map((r) => ({
        ...r.item,
        openingStrips: r.item.openingStrips ?? defaultOpening,
      }));
      const res = await medicineService.bulkImport(payload);
      const parts = [
        res.imported ? `${res.imported} medicine(s)` : '',
        res.batchesAdded ? `${res.batchesAdded} opening batch(es)` : '',
      ].filter(Boolean);
      toast.success(
        parts.length ? `Imported ${parts.join(' and ')}` : 'Import complete',
        res.skipped ? `${res.skipped} duplicate(s) skipped` : undefined,
      );
      setRows([]);
      setFileName('');
      onClose();
    } catch (e) {
      toast.error('Bulk import failed', errorMessage(e));
    } finally {
      setImporting(false);
    }
  };

  const reset = () => {
    setRows([]);
    setFileName('');
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={reset}
      title="Bulk import medicines"
      size="lg"
      footer={
        <>
          <Button onClick={reset}>Cancel</Button>
          <Button
            variant="primary"
            disabled={validRows.length === 0 || parsing}
            loading={importing}
            onClick={handleImport}
          >
            Import {validRows.length > 0 ? `${validRows.length} medicine${validRows.length === 1 ? '' : 's'}` : ''}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-dashed border-slate-300 bg-slate-50 p-3.5">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-ink">
              <FileSpreadsheet className="h-4 w-4 text-primary" />
              <span>Upload Excel (.xlsx, .xls, .csv) or PDF (.pdf)</span>
            </div>
            <p className="text-[11px] text-slate-500">
              Columns: name, genericName, manufacturer, category, form, hsn, barcode, mrp, gstRate, unitsPerStrip, schedule.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" icon={<Download className="h-3.5 w-3.5" />} onClick={downloadTemplate}>
              Template
            </Button>
            <Button
              size="sm"
              variant="primary"
              loading={parsing}
              icon={<Upload className="h-3.5 w-3.5" />}
              onClick={() => inputRef.current?.click()}
            >
              Choose file
            </Button>
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx,.xls,.csv,.pdf"
              className="hidden"
              onChange={(e) => {
                void handleFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </div>
        </div>

        {fileName && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-white px-3 py-2 text-xs">
            <div className="flex items-center gap-1.5 font-medium text-ink">
              <FileText className="h-3.5 w-3.5 text-slate-400" />
              <span>{fileName}</span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-1.5 text-slate-600">
                <span>Default opening stock (strips):</span>
                <input
                  type="number"
                  min={0}
                  max={10000}
                  value={defaultOpening}
                  onChange={(e) => setDefaultOpening(Math.max(0, Math.round(Number(e.target.value) || 0)))}
                  className="h-7 w-16 rounded border border-line px-2 text-right tabular-nums text-ink"
                />
              </label>
              <Badge tone="success">{validRows.length} valid</Badge>
              {invalidRows.length > 0 && <Badge tone="danger">{invalidRows.length} invalid</Badge>}
            </div>
          </div>
        )}

        {invalidRows.length > 0 && (
          <Alert tone="warning">
            {invalidRows.length} row(s) have missing name or invalid MRP and will be skipped.
          </Alert>
        )}

        {rows.length > 0 && (
          <div className="max-h-72 overflow-auto rounded-md border border-line">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-2.5 py-2">#</th>
                  <th className="px-2.5 py-2">Name</th>
                  <th className="px-2.5 py-2">Generic</th>
                  <th className="px-2.5 py-2">Form</th>
                  <th className="px-2.5 py-2 text-right">MRP</th>
                  <th className="px-2.5 py-2 text-right">Opening</th>
                  <th className="px-2.5 py-2">Schedule</th>
                  <th className="px-2.5 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.slice(0, 100).map((r) => (
                  <tr key={r.rowNum} className={r.error ? 'bg-red-50/40' : undefined}>
                    <td className="px-2.5 py-1.5 text-slate-400 tabular-nums">{r.rowNum}</td>
                    <td className="px-2.5 py-1.5 font-medium text-ink">{r.item.name || '—'}</td>
                    <td className="px-2.5 py-1.5 text-slate-600">{r.item.genericName || '—'}</td>
                    <td className="px-2.5 py-1.5 text-slate-600">{r.item.form}</td>
                    <td className="px-2.5 py-1.5 text-right tabular-nums">₹{r.item.mrp.toFixed(2)}</td>
                    <td className="px-2.5 py-1.5 text-right tabular-nums">{(r.item.openingStrips ?? defaultOpening) > 0 ? `${r.item.openingStrips ?? defaultOpening} st` : '0'}</td>
                    <td className="px-2.5 py-1.5">{r.item.schedule}</td>
                    <td className="px-2.5 py-1.5">
                      {r.error ? <Badge tone="danger">{r.error}</Badge> : <Badge tone="success">Ready</Badge>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Modal>
  );
}
