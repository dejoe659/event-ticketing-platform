# Event Ticketing and Booking Platform

Software Development Course Capstone Project.

Organizers create and publish events, attendees book tickets with simulated payments,
and staff verify tickets by scanning QR codes. The platform prevents overselling,
processes cancellations and refunds exactly once, and runs an automated waitlist.

## Stack

- Frontend: HTML5, CSS3, vanilla JavaScript
- Backend: Node.js (>= 22.13.0), plain `node:http` REST API (no Express)
- Database: SQLite
- Tests: Node.js built-in test runner (`node:test`)

## Getting started

```bash
node --version      # must be 22.13.0 or higher
npm test            # run all tests
npm run demo        # Build 1 terminal demo (bookings, sold out, waitlist)
npm run demo:search # Build 2 terminal demo (search, filters, sorting)
```

## Project structure

```
src/domain/   plain business rules - no I/O, no HTTP, no database
scripts/      scripts you run manually (demos, seeding)
test/         automated tests (node:test)
docs/         milestones, user stories, AI development log
```

## Workflow

Each build is developed on its own branch (`build-1`, `build-2`, ...) and merged into
`main` through a reviewed pull request. Nothing is pushed directly to `main`.

See [docs/milestones.md](docs/milestones.md) for the nine builds and
[docs/ai-log.md](docs/ai-log.md) for the AI development log.
