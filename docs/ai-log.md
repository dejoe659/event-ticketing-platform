# AI Development Log

For every important AI-assisted task: what I asked, what the AI generated,
what was wrong or needed improvement, and what I changed.

## Setup - Repository and documentation

- **What I asked:** Set up a new repository for the Event Ticketing and Booking Platform with the required folder structure, milestones and user stories.
- **What the AI generated:** `README.md`, `package.json` (no dependencies, Node >= 22.13.0, ES modules), `.gitignore` (blocks `.env` and SQLite files), `docs/milestones.md`, `docs/user-stories.md` and this log.
- **What was wrong / needed improvement:** _To be filled in by me after review._
- **What I changed:** _To be filled in by me after review._

## Build 1 - Domain core in the terminal

- **What I asked:** Implement the Build 1 business rules (events, ticket tiers, bookings, available seats, booking references, FIFO waitlist, inventory, error handling) as pure modules in `src/domain/`, runnable in the terminal with no website, API or database.
- **What the AI generated:**
  - `src/domain/` modules: `errors.js`, `validation.js`, `money.js`, `event.js`, `ticketTier.js`, `inventory.js`, `bookingReference.js`, `booking.js`, `waitlist.js`, `index.js`.
  - `scripts/demo-build1.js`, a terminal walkthrough (`npm run demo`).
  - 25 `node:test` tests in `test/domain/`, including a check that `src/domain` imports no I/O modules.
- **What was wrong / needed improvement (found during AI self-review):**
  - The first `npm test` script (`node --test`) also ran the shared `test/domain/helpers.js` file as if it were a test. Fixed by limiting the runner to `test/**/*.test.js`.
  - `formatNaira` first used `toLocaleString('en-NG')`, whose output depends on the ICU data installed with Node. Replaced it with a simple digit-grouping regex so the output is identical on every machine and in CI.
  - Design decision: domain functions return new frozen objects instead of mutating, so a failed booking can never leave inventory half-updated. This does **not** solve concurrent overselling on its own; that is Build 5's job (SQLite transactions).
  - Clock and randomness are passed in (`now`, `randomInt`) so tests are deterministic and the domain stays pure.
- **What I changed:** _To be filled in by me after reviewing the code._

## Build 2 - Search, sorting and tests

- **What I asked:** Implement event search, filtering, sorting and discovery with `node:test` coverage, on a `build-2` branch created after PR #1 was merged.
- **What the AI generated:**
  - `src/domain/search.js`: `parseSearchQuery`, `searchEvents`, `sortSummaries`, `summarizeEvent`, `discoverEvents`, `normalizeText`.
  - `test/domain/search.test.js` and `test/domain/searchFixtures.js`: 24 new tests against a fixed catalogue (including a draft and an already-started event), for 49 tests in total.
  - `scripts/demo-build2.js` (`npm run demo:search`).
- **What was wrong / needed improvement (found during AI self-review):**
  - The first version of `discoverEvents` counted "Lagos" and "lagos" as two different cities. Fixed by grouping on the normalised text, and added a test for it.
  - A plain date such as `dateTo=2026-12-31` meant midnight at the *start* of that day, so events later that day were left out. Now a date without a time includes the whole day (UTC), with a test.
  - Design decision: the price filter matches an event if *any* of its tiers is in range, and price sorting uses the cheapest tier ("from NGN ..."). This should be confirmed against the assignment brief.
  - Design decision: sorting always breaks ties by date then id, so the same query always gives the same order. Without this, pages could repeat or skip events.
- **What I changed:** _To be filled in by me after reviewing the code._

## Build 3 - Architecture and server skeleton

- **What I asked:** After PR #2 was merged, create `build-3` from the updated `main`, run the existing 49 tests, and add a `node:http` server skeleton with a `/health` endpoint: architecture, request/response handling, status codes, routers, state management and static files.
- **What the AI generated:**
  - `src/server.js` (start, port 0 for tests, graceful shutdown), `src/app.js` (request flow and error handling), `src/config.js` (`PORT`, `HOST`, `LOG_REQUESTS`).
  - `src/http/`: `router.js` (method + path with `:params`, HEAD, 404/405), `request.js` (JSON body parsing with limits), `response.js`, `errors.js` (`HttpError` and the domain-code-to-status map), `static.js` (safe static files).
  - `src/routes/health.js` and `src/routes/index.js` (`GET /health`, `GET /api`).
  - `src/state/memoryStore.js`, an in-memory store with the same kind of functions the SQLite store will have in Build 5.
  - `public/index.html`, `public/css/styles.css`, `public/js/health.js`, a placeholder page that shows server health.
  - 41 new tests in `test/http/`, for 90 in total. They start a real server on a random port and use a controllable clock for uptime.
- **What was wrong / needed improvement (found during AI self-review):**
  - The public folder path was first built with `new URL(...).pathname`, which gives `/C:/...` on Windows and breaks static files there. Changed to `fileURLToPath`.
  - `fetch()` silently cleans up paths like `/../package.json`, so a traversal test written with `fetch` would pass even if the server were unsafe. Added a raw `node:http` request helper so the server sees the exact malicious path.
  - Design decision: `/health` checks the store and returns `503 degraded` if it fails, so in Build 5 it reports a broken database instead of saying "ok".
  - Design decision: unexpected errors return a generic `500` and are logged on the server; the message never reaches the client. Tested with a route that throws.
  - Design decision: only `X-Content-Type-Options: nosniff` is added now. Full security headers and rate limiting stay in Build 9 as the assignment orders them.
- **What I changed:** _To be filled in by me after reviewing the code._

## Build 4 - Working REST API

- **What I asked:** After PR #3 was merged, build the REST API for creating, publishing, searching and viewing events, booking tickets, simulated payments and retrieving bookings, with validation and error handling.
- **What the AI generated:**
  - `src/services/eventService.js`, `bookingService.js`, `serialize.js`: use cases between routes and domain rules.
  - `src/routes/events.js`, `src/routes/bookings.js`: 14 new endpoints (see `docs/api.md`).
  - `src/http/identity.js`: temporary `X-User-Id` / `X-User-Role` headers with `requireRole()` (401/403) until Build 7.
  - Domain additions: a 10-minute payment deadline (`paymentDueAt`), `EXPIRED` status and `expireBooking`, and `src/domain/payment.js` for simulated card payments (test cards, Luhn check, last 4 digits only, free tickets).
  - `scripts/demo-build4.js` (`npm run demo:api`), `docs/api.md`, and `.devcontainer/devcontainer.json` so the app runs in GitHub Codespaces.
  - 42 new tests (132 in total), including 30 simultaneous booking requests for 5 seats.
- **What was wrong / needed improvement (found during AI self-review):**
  - The new `PAYMENT_EXPIRED` and `PAYMENT_DECLINED` error codes at first had no HTTP status, so they would have become `400`. The Build 3 test "every domain error code has an HTTP status" caught it; they are now `409` and `402`.
  - Without a payment deadline, someone could book every seat, never pay, and block everyone else. Added the 10-minute hold and expiry.
  - Adding `EXPIRED` exposed a bug in Build 1's `cancelBooking`: it would have released an expired booking's seats a second time. It now refuses, with a test.
  - Design decision: other people's bookings and drafts return `404`, not `403`, so nobody can guess which booking references exist.
  - Design decision: prices are locked once an event is published, so everyone pays what was advertised.
  - Limitation: overselling is prevented here because Node runs each booking without pausing between reading and saving the seat count. This only holds for one process with in-memory data; Build 5 makes it a SQLite transaction.
  - Limitation: the identity headers are not secure. They are only a stand-in until Build 7.
  - Setup: running `http://127.0.0.1:3000` gave "site can't be reached" when the server wasn't running on the same computer. Added a Codespaces configuration and instructions in the README.
- **What I changed:** _To be filled in by me after reviewing the code._

## Build 5 - SQLite and overselling fix

- **What I asked:** Merge PR #4, then integrate SQLite with a schema, relationships, constraints and atomic transactions, persist bookings and inventory, and properly solve overselling.
- **What the AI generated:**
  - `src/db/connection.js` (opens the database with `node:sqlite`, sets `foreign_keys`, `WAL`, `busy_timeout`) and `src/db/schema.js` (numbered migrations with `user_version`; 4 STRICT tables with CHECK, foreign key and unique constraints).
  - `src/state/sqliteStore.js`: the same functions as the in-memory store, plus `transaction()` (`BEGIN IMMEDIATE` / `COMMIT` / `ROLLBACK`) and `inventoryAudit()`.
  - Services now wrap booking, payment, expiry, event creation, publishing and tier edits in transactions. The app uses SQLite by default (`DATABASE_PATH`, default `data/events.db`).
  - `docs/database.md`, `scripts/demo-build5.js` (`npm run demo:db`) and 23 new tests (155 in total), including 8 worker threads with separate connections racing for 5 seats.
- **What was wrong / needed improvement (found during AI self-review):**
  - A CHECK constraint alone does NOT stop overselling. With two connections that each read "4 sold" and save "5 sold", two people get one seat and the counter still looks valid. A test now shows this lost update on purpose. The real fix is taking the write lock (`BEGIN IMMEDIATE`) before reading.
  - The concurrency test was checked to make sure it can fail: with transactions switched off, it let 18-22 bookings through for 5 seats. With them on, it gave exactly 5 every time.
  - Payment needed care: a declined card must stay recorded, so the decline is returned from the transaction and the error is thrown only after the commit. Otherwise the rollback would erase the record.
  - A transaction callback that uses `await` would hold the lock while other requests run, so `transaction()` refuses async callbacks.
  - The Build 4 demo would have started writing to `data/events.db`. It now uses `:memory:` so it leaves nothing behind.
  - Test booking references first used the wrong format (`ABC234` instead of `EVT-XXXXXXXX`); fixed after the first test run.
  - Limitation: `node:sqlite` is still marked experimental in Node 22 and prints a warning; the API used here is stable in practice.
  - Limitation: user IDs are plain text until Build 7 adds a `users` table.
- **What I changed:** _To be filled in by me after reviewing the code._

