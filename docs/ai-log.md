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
