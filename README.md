# Fresh Mart — Supermarket POS & Management System

A full-stack single-store Indian Supermarket Management System with USB barcode POS billing, CGST/SGST tax invoices, split payments (Cash / UPI / Card), FIFO batch & expiry inventory tracking, purchasing, returns, expenses, financial reporting, and Role-Based Access Control (Owner, Admin, Cashier, Inventory Staff).

## Project Structure

Cleanly separated into **Frontend**, **Backend**, **Database**, and **Shared** layers with zero circular dependencies or merge conflicts:

```text
.
├── index.html                        # Vite SPA entry point
├── server.ts                         # Express + Vite unified server entry (port 3000)
├── package.json                      # Scripts & dependencies
├── tsconfig.json                     # TypeScript config + path aliases
├── vite.config.ts                    # Vite + React + Tailwind CSS v4 config
├── .env.example                      # Environment variable template (copy to .env)
└── src/
    ├── frontend/                     # React 19 + Tailwind CSS v4 + Motion UI
    │   ├── main.tsx                  # React root entry
    │   ├── App.tsx                   # Workspace shell & section navigation
    │   ├── index.css                 # Tailwind CSS v4 & pastel theme styling
    │   ├── config/
    │   │   └── firebase.ts           # Firebase Web Auth client initialization
    │   ├── context/
    │   │   └── AuthContext.tsx       # Auth state + Bearer-token API client
    │   └── components/
    │       ├── auth/SignInScreen.tsx
    │       ├── common/AppLogo.tsx
    │       ├── layout/               # Sidebar & sculpted folder-tab header
    │       ├── ui/                   # Reusable TextInput, TextareaInput, SelectInput & DataTable
    │       └── views/                # Dashboard, POS, Products, Inventory, Purchasing, Sales, Reports
    │
    ├── backend/                      # Express REST API + Business Logic
    │   ├── config/
    │   │   └── firebaseAdmin.ts      # Firebase Admin SDK JWT verification
    │   ├── middleware/
    │   │   └── auth.ts               # Bearer token verification & RBAC middleware
    │   ├── rbac/
    │   │   └── permissions.ts        # Role permission matrix (Owner/Admin/Cashier/Inventory)
    │   ├── routes/
    │   │   └── apiV1.ts              # Versioned /api/v1 endpoints with Zod validation
    │   └── services/
    │       └── supermarketService.ts # Transactional POS checkout, GST, FIFO stock, reports
    │
    ├── db/                           # PostgreSQL + Drizzle ORM
    │   ├── index.ts                  # pg.Pool connection & Drizzle instance
    │   ├── schema.ts                 # 19 normalized PostgreSQL tables
    │   └── drizzle.config.ts         # Drizzle Kit configuration
    │
    └── shared/                       # Cross-layer TypeScript contracts
        └── types/
            └── supermarket.ts        # Shared DTOs & INR currency formatter
```

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, Motion (`motion/react`), Lucide React Icons
- **Backend:** Node.js, Express 4, TypeScript (`tsx`), Zod (request validation)
- **Database:** PostgreSQL (`pg` connection pool) + Drizzle ORM & Drizzle Kit (19 normalized tables)
- **Authentication & RBAC:** Firebase Auth (Google Sign-In client SDK) + Firebase Admin SDK (server-side ID token verification) + PostgreSQL role mapping

## Local Setup & Database Connection

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   ```bash
   cp .env.example .env
   ```
   Fill in your PostgreSQL credentials (`DB_CONNECTION`, `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD`) in `.env`.

3. **Push the PostgreSQL schema (creates all 19 tables):**
   ```bash
   npm run db:push
   ```

4. **Configure Firebase Authentication:**
   Update `firebase-applet-config.json` with your Firebase project config and enable Google Sign-In in the Firebase Console.

5. **Run in development:**
   ```bash
   npm run dev
   ```
   Opens on `http://localhost:3000` (Express `/api/v1` backend + Vite frontend middleware).

6. **Build & run for production:**
   ```bash
   npm run build
   npm start
   ```
