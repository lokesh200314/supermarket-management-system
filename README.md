# Fresh Mart — Supermarket POS & Management System

A full-stack single-store Indian Supermarket Management System with USB barcode POS billing, CGST/SGST tax invoices, split payments (Cash / UPI / Card), FIFO batch & expiry inventory tracking, purchasing, returns, expenses, financial reporting, and Role-Based Access Control (Owner, Admin, Cashier, Inventory Staff).

## Project Architecture

The repository is cleanly split into two standalone applications (`backend/` and `frontend/`) orchestrated from the root via `concurrently`:

```text
supermarket-management-system/
├── package.json                  # Root orchestrator (concurrently run, build, lint, db)
├── backend/                      # Standalone Express + TypeScript + PostgreSQL API (:3000)
│   ├── package.json
│   ├── tsconfig.json
│   ├── .env.example
│   └── src/
│       ├── server.ts             # Express bootstrap, CORS, security headers, /health, /api/v1
│       ├── config/
│       │   ├── firebaseAdmin.ts  # Firebase Admin JWT verification
│       │   └── firebaseConfig.json
│       ├── db/
│       │   ├── index.ts          # pg.Pool + Drizzle ORM instance
│       │   ├── schema.ts         # 19 PostgreSQL tables
│       │   └── drizzle.config.ts # Drizzle Kit config
│       ├── middleware/
│       │   └── auth.ts           # Dual auth (local HMAC token + Firebase ID token) & RBAC
│       ├── rbac/
│       │   └── permissions.ts    # Role permission matrix
│       ├── routes/
│       │   ├── index.ts          # /api/v1 router aggregator
│       │   ├── auth.routes.ts    # /api/v1/auth/*
│       │   ├── dashboard.routes.ts
│       │   ├── catalog.routes.ts # /categories, /products
│       │   ├── inventory.routes.ts
│       │   ├── purchasing.routes.ts
│       │   ├── sales.routes.ts   # /pos/sessions/*, /sales/*, /customers
│       │   └── admin.routes.ts   # /expenses, /reports, /users, /settings, /audit-logs
│       ├── services/
│       │   └── supermarketService.ts
│       └── utils/
│           ├── http.ts           # Standard error & ID param helpers
│           └── localAuth.ts      # scrypt password hashing & HMAC tokens
│
└── frontend/                     # Standalone React 19 + Vite + Tailwind CSS v4 SPA (:5173)
    ├── package.json
    ├── tsconfig.json
    ├── vite.config.ts            # Proxies /api -> http://localhost:3000
    ├── index.html
    └── src/
        ├── main.tsx              # BrowserRouter entry
        ├── App.tsx               # AuthProvider + declarative Routes
        ├── index.css             # Tailwind v4 & theme styles
        ├── config/
        │   ├── firebase.ts       # Firebase Web Auth client
        │   └── firebaseConfig.json
        ├── context/
        │   └── AuthContext.tsx   # Email/Password + Google auth state & API client
        ├── routes/
        │   ├── routeConfig.ts    # Centralized route definitions, icons & permissions
        │   └── RouteGuards.tsx   # RequireAuth, PublicOnlyRoute, RequirePermission, 404
        ├── types/
        │   └── supermarket.ts    # Frontend DTOs & INR formatter
        └── components/
            ├── auth/SignInScreen.tsx
            ├── common/AppLogo.tsx
            ├── layout/           # WorkspaceLayout, Sidebar, TopHeaderTab, MobileBottomNav
            ├── ui/               # DataTable, TextInput, SelectInput
            └── views/            # Dashboard, POS, Products, Inventory, Purchasing, Sales, Reports
```

## Setup & Running

1. **Install dependencies (root + backend + frontend):**
   ```bash
   npm run install:all
   ```

2. **Configure environment (`backend/.env`):**
   ```bash
   cp backend/.env.example backend/.env
   ```
   Fill in your PostgreSQL credentials (`DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD`) and `AUTH_SECRET`.

3. **Push PostgreSQL schema:**
   ```bash
   npm run db:push
   ```

4. **Run both Frontend & Backend concurrently (from root):**
   ```bash
   npm run dev
   ```
   - **Frontend (Vite):** `http://localhost:5173` (proxies `/api/*` to backend)
   - **Backend (Express API):** `http://localhost:3000`

5. **Or run Frontend & Backend separately in two terminals:**
   ```bash
   # Terminal 1 - Backend API
   cd backend && npm run dev

   # Terminal 2 - Frontend App
   cd frontend && npm run dev
   ```

6. **Typecheck & Build:**
   ```bash
   npm run lint
   npm run build
   ```
