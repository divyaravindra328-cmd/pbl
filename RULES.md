# Smart Canteen Ordering and Queue Management System — Engineering Rules

Follow these rules in every implementation step:

1. **Server-Side Validation & Pricing**
   - The server validates all inputs (quantities, IDs, roles, transitions, payloads).
   - The server calculates all prices, line totals, and subtotals directly from the database. Never trust client-supplied prices or totals.

2. **Atomic Checkout Transactions**
   - Checkout must execute inside a single SQLite database transaction (`better-sqlite3` `.transaction(...)`) covering order creation, `order_items` insertion, `order_status_history` logging, and atomic stock deduction (`stock_qty >= qty` check).

3. **Backend Role Enforcement & Status State Machine**
   - Enforce roles (`STUDENT`, `STAFF`, `ADMIN`) on every protected backend route via JWT authentication and role middleware.
   - Reject invalid order status transitions on the server and record valid transitions in `order_status_history`.

4. **No Real Payment Gateway**
   - Do not integrate any payment gateway. `UPI` (and `COUNTER` / `CASH`) are payment option labels only.

5. **Fake Data & Safe Error Handling**
   - Use fake/sample seed data only (no real student PII or credentials).
   - Never expose password hashes, JWT secrets/tokens, or stack traces in API error responses or logs returned to clients.

6. **UI, Code Quality, and Environment Config**
   - Build a mobile-first responsive UI using HTML, CSS, and vanilla JavaScript.
   - Keep code simple, clean, modular, and clearly commented.
   - Maintain both `.env` (gitignored) and `.env.example` for environment configuration.
