# PharmaCare — Frontend

Pharmacy management & billing console built with React 19, Vite, TypeScript, Tailwind CSS v4, React Router, Zustand, Motion, Recharts, React Hook Form + Zod and Lucide icons.

> **Demo build.** Authentication, payments and prescription verification are **mocked** in the browser. No backend, payment gateway or database is contacted.

## Quick start

```bash
cd frontend
cp .env.example .env   # already present in the zip
npm install
npm run dev            # http://localhost:5173
npm run build          # type-check + production build
```

### Demo accounts (password `Pharma@123`)

| Role       | Email                      |
|------------|----------------------------|
| Admin      | admin@pharmacare.in        |
| Pharmacist | pharmacist@pharmacare.in   |
| Cashier    | cashier@pharmacare.in      |

The login screen has one-click buttons for each role.

## Modules

Dashboard · POS billing · Billing history · Medicines · Inventory · Purchases · Suppliers · Customers · Prescriptions · Expiry management · Returns & refunds · Expenses · Reports · Notifications · Staff & permissions · Audit logs · Settings.

## Business rules (src/utils/pharmacy.ts)

- **FEFO** batch allocation (first-expiry-first-out), auto-splitting across batches; manual batch pinning.
- **Units**: tablet / strip / box conversion from each medicine's pack size.
- **GST**: per-medicine rate, inclusive or exclusive pricing (Settings), CGST/SGST split, bill discount distributed proportionally, rounding to the rupee with round-off shown.
- **Expiry blocking**: expired batches and those within the configured window cannot be sold.
- **Negative-stock prevention** in POS, adjustments, returns and supplier returns.
- **Duplicate-checkout prevention**: in-flight guard + per-cart idempotency key checked by the store.
- **Prescription gate**: Schedule H/H1/X items need a pharmacist-verified prescription before payment.
- Purchases add batches to stock; sales deduct; approved returns restock only items inspected as resellable; write-offs feed expiry-loss reports. Every change is written to the audit log.

## POS keyboard shortcuts

`F2` search · `↑/↓` navigate results or change qty · `Enter` add / back to search · `F3` customer · `Alt+P` prescription · `F4` hold · `F6` held bills · `Alt+C` clear · `F9` or `Ctrl+Enter` pay · `F7`/`F8` print A4 / 80mm after sale.

## Project structure

```
src/
  components/ui       Reusable primitives (Button, Form, Modal/Drawer, DataTable, Tabs, …)
  components/common   Domain widgets (status badges, MedicinePicker, DateRange, chart tokens)
  layouts/            App shell: collapsible sidebar, compact header
  pages/              One file per module/route
  features/           Feature logic & shared dialogs (pos, invoice, reports, prescriptions…)
  routes/             Router, nav config, auth/permission guards
  services/           Typed async API layer (mock today, HTTP later)
  store/              Zustand stores: db (mock database), auth, ui
  hooks/              Permissions, notifications, hotkeys, page loading
  types/              Domain types shared with the future backend
  utils/              Business rules, formatting, dates, CSV
  mocks/              Deterministic seed data and demo credentials
```

## Connecting the backend

1. Set `VITE_API_URL` (e.g. `https://api.example.com/api`) and `VITE_USE_MOCK_API=false`.
2. Replace the bodies in `src/services/*.ts` with `http()` calls from `src/services/client.ts` — each service maps 1:1 to a REST resource (noted in comments). Pages only talk to services and stores, so no UI changes are needed.
3. Move the rules in `src/utils/pharmacy.ts` to the server and keep them authoritative there (stock, GST, FEFO, idempotent checkout). Enforce RBAC on every endpoint — the UI checks are cosmetic.

Target stack: Node.js + Express + Prisma on Neon PostgreSQL (hosted on Render); this frontend deploys to Vercel (`vercel.json` handles SPA routing).

## Data & privacy

Only non-sensitive demo data is persisted to `localStorage`. Passwords and tokens are never stored; prescription images stay in memory only. Reset everything from **Settings → Data**.

## Printing

Invoices print via the browser in A4 or 80mm thermal layouts — choose **Save as PDF** in the print dialog for a PDF.
