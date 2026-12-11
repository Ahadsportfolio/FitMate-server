# FixMate Server

Express API for FixMate. Configure runtime secrets in `.env`; never commit real environment values.

## Local demo data

The seed command creates BetterAuth demo accounts, approved and moderated services, bookings in every status, and a matching test payment record. It is idempotent and only runs against a local MongoDB database.

1. Copy `.env.example` to `.env` and set `MONGODB_URI` to a MongoDB instance on `localhost`.
2. Set `DB_NAME=fixmate_demo` (or `fixmate_local` / `fixmate_test`) and `SEED_DEMO_DATA=true`.
3. Configure the admin, technician, and customer emails/passwords in `.env`. Optional second technician/customer accounts can also be supplied.
4. Verify the client `.env.local` uses the same local MongoDB URI and database name. A local client pointed at a remote database could create accounts there.
5. Start the client with `npm run dev`.
6. From this directory, run `npm run seed:demo`.

The command refuses production mode, remote MongoDB hosts, non-demo database names, and non-local client URLs. Existing accounts must sign in successfully with the configured password; the script never resets passwords. It does not print credential values. Do not run it against a live database.
