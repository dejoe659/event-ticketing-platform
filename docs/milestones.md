# Milestones

The platform is developed in nine builds. Each build has its own branch and pull request.

| Build | Branch | Focus | Status |
| --- | --- | --- | --- |
| 1 | build-1 | Domain core in the terminal | In review (PR open) |
| 2 | build-2 | Search, sorting and tests | Not started |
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
Event search, filtering, sorting, discovery, unit tests and acceptance criteria with `node:test`.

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
