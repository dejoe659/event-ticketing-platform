# Database (Build 5)

The app stores everything in **SQLite** through `node:sqlite`, which is built into
Node.js 22.13+. No npm package is needed. Node prints an `ExperimentalWarning` the
first time SQLite loads. That is expected and harmless.

- File: `data/events.db` (created automatically, git-ignored). Change it with `DATABASE_PATH`.
- Tests use `DATABASE_PATH=:memory:`, so each test server gets a fresh, empty database in RAM.
- To start again with no data, stop the server and delete the `data/` folder.

## Tables and relationships

```mermaid
erDiagram
  events ||--o{ ticket_tiers : "has"
  events ||--o{ bookings : "for"
  ticket_tiers ||--o{ bookings : "claims seats of"
  bookings ||--o{ payments : "paid by"
  events { TEXT id PK  TEXT organizer_id  TEXT status  INTEGER starts_at }
  ticket_tiers { TEXT id PK  TEXT event_id FK  INTEGER price_minor  INTEGER capacity  INTEGER sold }
  bookings { TEXT reference PK  TEXT tier_id FK  INTEGER quantity  INTEGER total_minor  TEXT status }
  payments { TEXT id PK  TEXT booking_reference FK  INTEGER amount_minor  TEXT status }
```

`users`, `sessions`, refunds, waitlists and check-ins arrive as new migrations in Builds 7-9.
Until Build 7, `organizer_id` and `attendee_id` are plain text with no foreign key.

## Rules the database enforces itself

| Rule | How |
| --- | --- |
| A tier can never have more seats sold than it has | `CONSTRAINT tier_not_oversold CHECK (sold <= capacity)` and `sold >= 0` |
| Money is whole kobo | `INTEGER` columns in `STRICT` tables: `10.5` is refused |
| Prices and amounts are not negative | `CHECK (price_minor >= 0)` etc. |
| A booking's total is correct | `CHECK (total_minor = unit_price_minor * quantity)` |
| Only known statuses | `CHECK (status IN (...))` |
| 1-10 tickets per booking | `CHECK (quantity BETWEEN 1 AND 10)` |
| Tiers, bookings, payments point at real rows | `REFERENCES` with `PRAGMA foreign_keys = ON` |
| Booking references are unique | `PRIMARY KEY` |
| At most one successful payment per booking | partial unique index `WHERE status = 'SUCCEEDED'` |

Times are stored as `INTEGER` milliseconds since 1970 (UTC), exactly `Date.getTime()`.

## How overselling is prevented

The danger is a **lost update**: two requests both read "4 of 5 sold", both decide there
is a seat, and both save "5 sold". Two people now hold one seat, and the counter still
looks valid, so the `CHECK` constraint never fires. `test/db/concurrency.test.js` shows
this happening on purpose with two connections.

The fix is that every booking runs inside `store.transaction()`:

```
BEGIN IMMEDIATE        <- take SQLite's write lock BEFORE reading
  read tier (sold)     <- nobody else can change it now
  domain rule: enough seats? otherwise SOLD_OUT
  save tier + booking
COMMIT                 <- release the lock; or ROLLBACK if anything threw
```

Another connection that wants to write, even from a different Node process, waits
(`busy_timeout = 5000` ms) until the first one commits, then reads the new number.
Bookings take turns for the few milliseconds they need, so only one can claim the last seat.

Three layers of protection:
1. **Domain rule** (`reserveSeats`) refuses to go past capacity and gives the `SOLD_OUT` message.
2. **Transaction** (`BEGIN IMMEDIATE`) makes read, check and save one step that cannot interleave.
3. **CHECK constraint** refuses an oversold tier even if a future bug skips 1 and 2.

Evidence: 8 worker threads, each with its own database connection, make 24 simultaneous
booking attempts for 5 seats. Exactly 5 succeed and 19 get `SOLD_OUT`. With transactions
switched off, the same test let 18-22 bookings through, and the CHECK constraint never fired.

Also in transactions: payment (pay + confirm), expiring unpaid holds, creating an event
with its tiers, publishing, and editing a tier's capacity.

## Migrations

`src/db/schema.js` holds numbered migrations. SQLite's `PRAGMA user_version` remembers the
last one applied, so on start-up only newer migrations run, each in its own transaction.
Never edit a merged migration. Add a new one.

## Files

```
src/db/connection.js     open the database, set PRAGMAs, run migrations
src/db/schema.js         migrations (tables, constraints, indexes)
src/state/sqliteStore.js same functions as the in-memory store + transaction() and inventoryAudit()
```
