# REST API (Build 4)

Base URL when running locally: `http://127.0.0.1:3000`. All bodies are JSON
(`Content-Type: application/json`). Money is always whole **kobo** (`500000` = NGN 5,000.00).

## Who is calling (temporary)

Until login arrives in Build 7, send who you are in two headers:

```
X-User-Id: chidi
X-User-Role: attendee        # organizer | attendee | staff
```

This is **not secure**; anyone can send any header. It exists so ownership rules can be
built and tested now. Build 7 replaces it with real sessions without changing the routes.

## Endpoints

| Method | Path | Who | Success |
| --- | --- | --- | --- |
| GET | `/health` | anyone | 200 |
| GET | `/api/events` | anyone | 200 search results |
| GET | `/api/events/discover` | anyone | 200 upcoming events and filter counts |
| GET | `/api/events/:id` | anyone (drafts: owner only) | 200 event with tiers |
| POST | `/api/events` | organizer | 201 draft event |
| PATCH | `/api/events/:id` | owner organizer | 200 |
| POST | `/api/events/:id/publish` | owner organizer | 200 |
| POST | `/api/events/:id/tiers` | owner organizer | 201 tier |
| PATCH | `/api/events/:id/tiers/:tierId` | owner organizer | 200 tier |
| GET | `/api/events/:id/bookings` | owner organizer | 200 `{ items }` |
| GET | `/api/organizer/events` | organizer | 200 `{ items }` (drafts included) |
| POST | `/api/bookings` | attendee | 201 booking held for 10 minutes |
| GET | `/api/bookings` | attendee | 200 `{ items }` my bookings |
| GET | `/api/bookings/:reference` | the attendee or the event's organizer | 200 booking with payments |
| POST | `/api/bookings/:reference/pay` | the attendee | 200 `{ booking, payment }` |

### Search parameters (`GET /api/events`)

`q`, `category`, `city`, `dateFrom`, `dateTo`, `minPriceMinor`, `maxPriceMinor`,
`availableOnly=true`, `sort` (`date_asc`, `date_desc`, `price_asc`, `price_desc`, `title_asc`, `newest`),
`page`, `pageSize` (max 50). Example: `/api/events?q=jazz&city=Lagos&sort=price_asc`.

### Create an event

```bash
curl -X POST http://127.0.0.1:3000/api/events \
  -H "Content-Type: application/json" -H "X-User-Id: org-ada" -H "X-User-Role: organizer" \
  -d '{"title":"Lagos Tech Summit","venue":"Landmark Centre","city":"Lagos","category":"tech",
       "startsAt":"2027-01-15T09:00:00Z","endsAt":"2027-01-15T17:00:00Z",
       "tiers":[{"name":"Regular","priceMinor":500000,"capacity":100}]}'
```

`tiers` is optional; you can add tiers later. Prices can change while the event is a draft
and are locked once it is published. Capacity can still change but never below seats sold.

### Book and pay

```bash
curl -X POST http://127.0.0.1:3000/api/bookings \
  -H "Content-Type: application/json" -H "X-User-Id: chidi" -H "X-User-Role: attendee" \
  -d '{"eventId":"<event id>","tierId":"<tier id>","quantity":2}'

curl -X POST http://127.0.0.1:3000/api/bookings/EVT-XXXXXXXX/pay \
  -H "Content-Type: application/json" -H "X-User-Id: chidi" -H "X-User-Role: attendee" \
  -d '{"cardNumber":"4242 4242 4242 4242"}'
```

- A booking starts as `PENDING_PAYMENT` and holds its seats until `paymentDueAt` (10 minutes).
- If it is not paid in time it becomes `EXPIRED` and the seats go back on sale.
- Test cards: `4242 4242 4242 4242` succeeds, `4000 0000 0000 0002` is declined. Other
  numbers must pass the Luhn check. Free bookings (total 0) need no card.
- Only the last 4 digits are stored. The amount always comes from the booking, never the client.

## Errors

Every error has the same shape:

```json
{ "error": { "code": "SOLD_OUT", "message": "\"VIP\" is sold out", "details": { "available": 0, "requested": 1 } } }
```

| Status | Codes |
| --- | --- |
| 400 | `VALIDATION_ERROR` (with `details.field`), `INVALID_JSON` |
| 401 | `UNAUTHENTICATED` (missing or invalid identity headers) |
| 402 | `PAYMENT_DECLINED` |
| 403 | `FORBIDDEN` (wrong role, or not your event) |
| 404 | `NOT_FOUND` (also used for other people's bookings and drafts, so they cannot be probed) |
| 405 | `METHOD_NOT_ALLOWED` |
| 409 | `SOLD_OUT`, `INVALID_STATE`, `PAYMENT_EXPIRED`, `EVENT_NOT_PUBLISHED`, `ALREADY_CANCELLED`, `DUPLICATE` |
| 413 / 415 | `PAYLOAD_TOO_LARGE` / `UNSUPPORTED_MEDIA_TYPE` |
| 500 | `INTERNAL_ERROR` (details are never shown) |
