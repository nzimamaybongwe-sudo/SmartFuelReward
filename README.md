# GAUGE — Smart Fuel Station Platform

> *"Fuel loyalty, measured."*

## Stack (Phase 1)
- **Frontend**: Next.js 15 (App Router) + React 19 + TypeScript + Tailwind CSS
- **Backend**: Next.js Route Handlers + Service Layer (`src/server/services/*`) + Zod
- **Database**: WAMP MySQL (`gauge_db`) via Prisma ORM (Postgres-ready schema)
- **Email & OTP**: Nodemailer SMTP (equivalent to PHPMailer) + SMS OTP interface

## Setup
1. Ensure WAMP MySQL is running and `gauge_db` exists.
2. Configure `.env`:
   - `DATABASE_URL="mysql://root:@localhost:3306/gauge_db"`
   - `AUTH_SECRET` (32+ char secret)
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` (optional in dev — OTP prints to server console if omitted)
3. Push schema & seed:
   ```bash
   npx prisma db push
   npm run db:seed
   npm run test
   npm run dev
   ```

## Demo Accounts (password: `password123`)
- **Owner/Admin**: `owner@gauge.sz`
- **Manager**: `manager@gauge.sz`
- **Attendant**: `attendant@gauge.sz`
- **Customer**: `customer@gauge.sz` (`+26876123456`)
