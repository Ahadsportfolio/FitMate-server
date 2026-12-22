# FixMate Server

**Project Name:** FixMate — Verified Device & Appliance Repair Booking Platform (Backend API)  
**Purpose:** Express.js (ESM) REST API powering service discovery, technician service CRUD, role-enforced repair booking pipelines, admin moderation, analytics, and Stripe Checkout + Webhook payment processing on MongoDB.  
**Live URL:** https://fitmate-server.vercel.app/

## Submission Details
- **Admin Email:** `admin@fixmate-demo.com`
- **Admin Password:** `Admin@123`
- **Technician Email:** `rahim.tech@fixmate-demo.com`
- **Technician Password:** `Tech@1234`
- **Customer Email:** `customer@fixmate-demo.com`
- **Customer Password:** `Customer@123`
- **Live Site Link:** https://fixmate-client-mu-dusky.vercel.app/
- **GitHub Repository (Server):** https://github.com/Ahadsportfolio/FitMate-server
- **GitHub Repository (Client):** https://github.com/Ahadsportfolio/FixMate-client

These demo logins were verified against the `fixmate` database. The live site
responds, but hosted sign-in still depends on the Vercel projects using the
matching database environment configuration.

Do not use these demo credentials for personal accounts. Create additional
accounts with the local/test-only seed tooling when needed.

## Key Features
- **MongoDB-driven Public Service Search, Filter, Sort & Pagination:** `GET /api/services` supports `q`, `category`, `mode`, `sort` (`newest`, `price_asc`, `price_desc`), `page`, and `limit` using escaped regex queries.
- **JWT + Database Role Middlewares:** `verifyToken` verifies HS256 JWTs and fetches the user's live role from MongoDB (`user` collection), paired with `verifyCustomer`, `verifyTechnician`, and `verifyAdmin`.
- **Enforced Job Status Pipeline:** Atomic transitions via `PATCH /api/bookings/:id/status` (`requested -> accepted/rejected`, `accepted -> in-progress`, `in-progress -> completed` with `finalAmount > 0`) and customer cancellation (`requested -> cancelled`).
- **Stripe Checkout & Idempotent Webhooks:** `POST /api/payments/create-checkout-session`, `GET /api/payments/verify`, and raw-body `POST /api/webhooks/stripe` sharing idempotent `recordPayment(session)` backed by unique MongoDB indexes (`stripeSessionId`, `bookingId`).
- **Admin Moderation & Analytics:** User role management (with self-role change prevention), service approval queue, platform bookings oversight, and transaction ledger with total revenue.

## NPM Packages Used
- `express`
- `mongodb`
- `jsonwebtoken`
- `stripe`
- `cors`
- `dotenv`
- `helmet`
- `morgan`

## Scripts
- `npm run dev` — Start Express server with file watching (`src/index.js`).
- `npm start` — Start production Express server.
- `npm run make-admin -- <email>` — Promote an existing signed-up user in `<DB_NAME>.user` to `role: 'admin'`.
- `npm run seed:demo` — Idempotent local/test seed script (requires `SEED_DEMO_DATA=true` and local MongoDB).

## Environment Variables
Copy `.env.example` to `.env` and fill in:
`PORT`, `MONGODB_URI`, `DB_NAME`, `JWT_SECRET`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `CLIENT_URL`, `CORS_ORIGINS`.

## Vercel Serverless Deployment
Configured with `api/index.js` and `vercel.json` to run Express as a Vercel serverless handler with cached MongoDB connections.
