# PharmaCare

Full-stack pharmacy management and POS system built with React, Vite, Express, TypeScript, Prisma, and Neon PostgreSQL.

## Architecture

- **`frontend/`**: React 19, TypeScript, Vite, Tailwind CSS, Zustand, React Hook Form + Zod, Recharts.
- **`backend/`**: Node.js 20+, Express, TypeScript, Prisma ORM, Neon PostgreSQL, Zod, `httpOnly` JWT cookie auth, `bcrypt`, `helmet`, `cors`, `express-rate-limit`, `pino`, `nodemailer`, and Vitest + Supertest.

## Features

- **POS & Billing**: Multi-unit sales (tablet/strip/box), automatic FEFO (First-Expiry-First-Out) batch allocation, GST calculation (inclusive/exclusive), split payments (`cash`, `upi`, `card`, `credit`), held bills, and printable A4/thermal invoices.
- **Inventory & Expiry**: Batch-level stock tracking, stock movements ledger, manual adjustments, quarantine/restore, write-offs, and expiry alerts.
- **Purchases & Suppliers**: Purchase invoices with automatic batch creation, effective cost calculation across free goods, supplier payments, and supplier returns.
- **Prescriptions & Schedule Enforcement**: Drug schedule enforcement (`OTC`, `H`, `H1`, `X`) requiring verified prescriptions before checkout.
- **Returns & Credit**: Partial/full customer returns with inspection (`resellable`, `damaged`, `expired`) and automatic restocking, plus customer credit limits and payment collection.
- **Staff, RBAC & Audit**: Role-based permissions (`admin`, `pharmacist`, `cashier`), audit trail, configurable pharmacy/tax/invoice/inventory settings, and SMTP email notifications (password reset & staff onboarding).

## Project Structure

```text
PharmaCare/
├── backend/
│   ├── prisma/schema.prisma   # PostgreSQL schema (Neon)
│   ├── src/
│   │   ├── config/            # Env validation, Prisma client, Pino logger
│   │   ├── middleware/        # httpOnly JWT auth & permission guards
│   │   ├── routes/            # REST API modules under /api
│   │   ├── scripts/           # Admin bootstrap CLI script
│   │   ├── utils/             # FEFO/GST rules, mailer, audit, formatting
│   │   ├── app.ts
│   │   └── server.ts
│   ├── tests/                 # Vitest + Supertest unit & integration tests
│   ├── render.yaml            # Render deployment blueprint
│   └── .env.example
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── features/
│   │   ├── pages/
│   │   ├── services/          # Typed API client & service wrappers
│   │   ├── store/             # Zustand auth, UI, and hydrated DB store
│   │   └── types/
│   ├── vercel.json
│   └── .env.example
└── .gitignore
```

## Local Setup

### 1. Backend

```bash
cd backend
cp .env.example .env
# Fill in DATABASE_URL, DIRECT_URL, JWT_SECRET, CORS_ORIGIN, and SMTP_* values
npm install
npx prisma generate
npx prisma db push
npm run dev
```

The API runs on `http://localhost:4000` with a health check at `GET /api/health`.

### 2. Frontend

```bash
cd frontend
cp .env.example .env
# Set VITE_API_URL=http://localhost:4000 and VITE_USE_MOCK_API=false
npm install
npm run dev
```

The app runs on `http://localhost:5173`. On first launch with an empty database, `/login` presents the **Initial setup** form to create the first administrator account (`POST /api/auth/setup`).

## Testing & Typechecking

```bash
# Backend unit & API integration tests (Vitest + Supertest)
cd backend
npm test
npm run build

# Frontend typecheck & production build
cd frontend
npm run typecheck
npm run build
```

## Deployment

- **Backend (Render)**: Uses [backend/render.yaml](backend/render.yaml) (`buildCommand: npm ci && npm run build`, `startCommand: npm run start:render`). Set `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, `CORS_ORIGIN`, and `SMTP_*` environment variables in Render.
- **Frontend (Vercel)**: Uses [frontend/vercel.json](frontend/vercel.json). Set `VITE_API_URL` to your deployed Render API URL and `VITE_USE_MOCK_API=false`.
