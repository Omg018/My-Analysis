# Omniverse Logix – Business Management & Intelligence Platform

Internal operating system and business intelligence platform for **Omniverse Logix**, built with React, TypeScript, Tailwind CSS, Recharts, Node.js, Express, Prisma ORM, and SQLite (dev) / PostgreSQL (production).

## Quick Start (Local Development)

### 1. Backend Setup
```powershell
cd backend
npm install
npx prisma generate
npx prisma db push
# Optional: load realistic sample/demo data
npm run prisma:seed
# Start API server (port 4000)
npm run dev
```

### 2. Frontend Setup
```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` and sign in with the default Owner credentials:
- **Email**: `owner@omniverselogix.com`
- **Password**: `admin123`

(If demo data was seeded with `npm run prisma:seed`, sample staff accounts `sales@omniverselogix.com`, `dev@omniverselogix.com`, and `accountant@omniverselogix.com` are also available with password `staff123`.)

## Production Deployment (PostgreSQL)

1. Update `backend/prisma/schema.prisma`: change `provider = "sqlite"` to `provider = "postgresql"`.
2. Set `DATABASE_URL` in `backend/.env` to your PostgreSQL connection string and use a strong `JWT_SECRET`.
3. Run `npx prisma migrate deploy` and `npx tsx prisma/init-prod.ts` (creates initial settings and Owner account without sample data).
4. Build backend (`npm run build`) and frontend (`npm run build`).

## Running Automated Tests

```powershell
cd backend
npm test
```

