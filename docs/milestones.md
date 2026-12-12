# Milestones

The platform is developed in nine builds. Each build has its own branch and pull request.

| Build | Branch | Focus | Status |
| --- | --- | --- | --- |
| 1 | build-1 | Domain core in the terminal | Complete (PR #1 merged) |
| 2 | build-2 | Search, sorting and tests | In review (PR open) |
| 3 | build-3 | Architecture and server skeleton | Not started |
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
HTTP server with `node:http`, request/response handling, status codes, routers, state management, static files, `/health`.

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
