# User Stories

## Organizer
- As an organizer, I can register and log in so that I can manage my events.
- As an organizer, I can create an event with a title, description, venue, city, category and date so attendees know what it is.
- As an organizer, I can edit my event's information while it is a draft or published.
- As an organizer, I can add ticket tiers (for example Regular and VIP) with a price and quantity.
- As an organizer, I can publish an event so attendees can find and book it.
- As an organizer, I can view the bookings for my own events only.

## Attendee
- As an attendee, I can register and log in.
- As an attendee, I can browse, search, filter and sort published events.
- As an attendee, I can view an event's details and its ticket tiers.
- As an attendee, I can book tickets and pay with a simulated payment.
- As an attendee, I get a clear SOLD_OUT message when no seats remain.
- As an attendee, I can join the waitlist of a sold-out tier and keep my place in line.
- As an attendee, I am offered a released seat for a limited time when I am first in line.
- As an attendee, I can view my booking history and my tickets.
- As an attendee, I can cancel an eligible booking and receive a refund based on how close the event is.

## Staff
- As a staff member, I can log in and see only the events assigned to me.
- As a staff member, I can scan a ticket QR code and see whether it is valid.
- As a staff member, I am warned when a ticket is forged, expired, for another event or already used.

## System rules
- The last available seat can be claimed by exactly one booking.
- A booking is cancelled, refunded and its seats released exactly once.
- Money is stored as whole numbers of kobo, never floating-point.
- Users cannot access resources their role does not allow.
