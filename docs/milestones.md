# Milestones

The platform is developed in nine builds. Each build has its own branch and pull request.

| Build | Branch | Focus | Status |
| --- | --- | --- | --- |
| 1 | build-1 | Domain core in the terminal | Complete (PR #1 merged) |
| 2 | build-2 | Search, sorting and tests | Complete (PR #2 merged) |
| 3 | build-3 | Architecture and server skeleton | In review (PR open) |
| 4 | build-4 | Working REST API | Not started |
| 5 | build-5 | SQLite and overselling fix | Not started |
| 6 | build-6 | Frontend on mock data | Not started |
| 7 | build-7 | Login, roles and connected application | Not started |
| 8 | build-8 | Refunds, waitlists and expiry | Not started |
| 9 | build-9 | QR check-in, CI and security | Not started |

## Build 1 - Domain core in the terminal

Business rules for events, ticket tiers, bookings, available seats, booking references,
a first-in-first-out waitlist, ticket inventory and error handling. Runs in the terminal
with no website, API or database.

Acceptance criteria:
- [x] Events can be created with validated fields and start as `draft`.
- [x] Events can be edited and published; publishing requires at least one ticket tier and a future start time.
- [x] Ticket tiers store price in whole minor units (kobo) and a capacity.
- [x] Available seats = capacity - sold, and can never go below zero.
- [x] Booking more seats than available fails with error code `SOLD_OUT`.
- [x] Bookings can only be made for published events and get a unique, readable reference.
- [x] Bookings move through `PENDING_PAYMENT -> CONFIRMED`, and `CANCELLED` exactly once.
- [x] Cancelling releases seats back to inventory exactly once.
- [x] The waitlist is first-in-first-out, rejects duplicates and reports positions.
- [x] All rule violations throw a `DomainError` with a stable `code`.
- [x] `src/domain` has no I/O, HTTP or database code.
- [x] `npm run demo` shows the rules working in the terminal.
- [x] `npm test` passes.

## Build 2 - Search, sorting and tests

Event search, filtering, sorting and discovery as pure functions in `src/domain/search.js`,
covered by `node:test`.

Acceptance criteria:
- [x] Only published events that have not started appear in search and discovery; drafts never leak, even through text search.
- [x] Text search matches title, description, venue, city and category, ignoring case and accents; every word must match.
- [x] Filters: category, city (case-insensitive), date range (a plain `dateTo` date includes that whole day), price range in kobo, and available-seats-only.
- [x] Filters can be combined with each other and with text search.
- [x] Sorting: `date_asc` (default), `date_desc`, `price_asc`, `price_desc`, `title_asc`, `newest`; ties are broken by date then id so the order is stable.
- [x] Pagination returns `items`, `total`, `page`, `pageSize`, `totalPages`; page size is capped at 50; a page past the end is empty, not an error.
- [x] Invalid queries (unknown sort or category, bad dates, negative or decimal prices, reversed ranges, bad paging) throw `VALIDATION_ERROR`.
- [x] Query values can be raw strings, ready for URL query parameters in Build 4.
- [x] Event summaries show the price range, seats left and a sold-out flag.
- [x] Discovery returns the next upcoming events plus category and city counts for filter menus.
- [x] `npm run demo:search` shows search working in the terminal.
- [x] `npm test` passes (Build 1 tests still pass).

## Build 3 - Architecture and server skeleton

A plain `node:http` server (no Express) with a small router, JSON request/response
helpers, error-to-status mapping, an in-memory state store, static file serving and `/health`.

Architecture (each layer only depends on the ones below it):

```
src/server.js        starts node:http, graceful shutdown
src/app.js           request flow: API routes -> router, everything else -> static files
src/routes/          route handlers grouped by feature (health now; events, bookings in Build 4)
src/http/            router, JSON body parsing, responses, error mapping, static files
src/state/           in-memory store (replaced by SQLite in Build 5, same functions)
src/domain/          pure business rules from Builds 1-2 (unchanged)
public/              static frontend files
```

Acceptance criteria:
- [x] `npm start` runs an HTTP server built on `node:http` only; `PORT` and `HOST` are configurable.
- [x] `GET /health` returns `200` JSON with status, service name, version, uptime, timestamp and storage status; it is never cached.
- [x] `/health` returns `503` with `status: "degraded"` when storage does not respond.
- [x] A router matches method and path, supports `:params`, answers `HEAD` for `GET` routes, and returns `404` for unknown paths and `405` with an `Allow` header for wrong methods.
- [x] All API errors use one JSON shape: `{ "error": { "code", "message", "details" } }`.
- [x] Domain error codes map to HTTP statuses (`VALIDATION_ERROR` 400, `NOT_FOUND` 404, `SOLD_OUT` and other conflicts 409).
- [x] Unexpected errors return a generic `500` without leaking internals, are logged, and the server keeps running.
- [x] JSON bodies: invalid JSON is `400`, non-JSON content type is `415`, bodies over 100 KB are `413`.
- [x] Static files are served from `public/` with correct content types; `../` path traversal and hidden files are blocked.
- [x] State lives behind a store interface so routes do not depend on how data is kept.
- [x] `npm test` passes (Build 1 and 2 tests still pass).

## Build 4 - Working REST API
Endpoints for creating, publishing, searching and viewing events, booking tickets, simulated payments and retrieving bookings, with validation and error handling.

## Build 5 - SQLite and overselling fix
Schema, relationships, constraints, atomic transactions, persistent bookings and inventory, concurrency protection.

## Build 6 - Frontend on mock data
Landing, discovery, search and filters, event details, ticket selection, booking, countdown timer, simulated payment, confirmation.

## Build 7 - Login, roles and connected application
Registration, login, password hashing, sessions, organizer/attendee/staff dashboards, role-based authorization.

## Build 8 - Refunds, waitlists and expiry
Cancellation policy, refund calculation and records, waitlist management, seat release, expiring offers, automatic progression, controllable clocks in tests.

## Build 9 - QR check-in, CI and security
Signed QR tickets, staff check-in, duplicate scan and forgery rejection, security headers, rate limiting, GitHub Actions, final demo.
