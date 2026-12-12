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
npm start           # start the server on http://127.0.0.1:3000
npm run dev         # same, restarting when files change
npm test            # run all tests
npm run demo        # Build 1 terminal demo (bookings, sold out, waitlist)
npm run demo:search # Build 2 terminal demo (search, filters, sorting)
npm run demo:api    # Build 4 terminal demo (events, booking, payment over HTTP)
npm run demo:db     # Build 5 terminal demo (SQLite persistence and overselling protection)
```

Data is saved in `data/events.db` (SQLite, created on first start, never committed).
Delete the `data/` folder to start fresh. See [docs/database.md](docs/database.md).

## Run it in your browser with GitHub Codespaces (no installs)

1. On the repository page, click the green **Code** button, open the **Codespaces** tab and click **Create codespace on main**.
2. Wait for it to finish setting up. The server starts by itself (`npm start` runs in the terminal).
3. A pop-up offers to open port 3000 in the browser. Click **Open in Browser**. If you miss it,
   open the **Ports** tab, find port 3000 and click the globe icon.
4. Add `/health` to the end of that address to see the health check.

The address `http://127.0.0.1:3000` only works on the computer where `npm start` is running.

## API

See [docs/api.md](docs/api.md) for every endpoint, the temporary `X-User-Id` / `X-User-Role`
headers, test card numbers and error codes. Errors always look like
`{ "error": { "code": "SOLD_OUT", "message": "...", "details": {} } }`.
Set `PORT` (default `3000`) and `HOST` (default `127.0.0.1`) to change where the server listens,
and `DATABASE_PATH` (default `data/events.db`) to change where data is stored.

## Project structure

```
src/server.js starts the node:http server
src/app.js    request flow: API routes or static files, error handling
src/routes/   API route handlers, grouped by feature
src/services/ use cases: load from the store, apply domain rules, save
src/http/     router, request/response helpers, error mapping, static files
src/state/    stores: SQLite (used by the app) and in-memory (same functions)
src/db/       SQLite connection, migrations and constraints
src/domain/   plain business rules - no I/O, no HTTP, no database
public/       static frontend files (HTML, CSS, JavaScript)
scripts/      scripts you run manually (demos, seeding)
test/         automated tests (node:test)
docs/         milestones, user stories, AI development log
```

## Workflow

Each build is developed on its own branch (`build-1`, `build-2`, ...) and merged into
`main` through a reviewed pull request. Nothing is pushed directly to `main`.

See [docs/milestones.md](docs/milestones.md) for the nine builds and
[docs/ai-log.md](docs/ai-log.md) for the AI development log.
