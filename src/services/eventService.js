import { randomUUID } from 'node:crypto';
import {
  DomainError, ErrorCodes, EventStatus, createEvent, createTicketTier, discoverEvents, publishEvent,
  searchEvents, updateEvent, updateTicketTier, validationError,
} from '../domain/index.js';
import { HttpError } from '../http/errors.js';
import { eventView, tierView } from './serialize.js';

/**
 * Event use cases: the steps between an HTTP request and the domain rules.
 * Services load from the store, call pure domain functions, then save.
 * They know nothing about HTTP requests, only about users and data.
 */
export function createEventService({ store, clock, newId = randomUUID }) {
  const notFound = () => new DomainError(ErrorCodes.NOT_FOUND, 'Event not found');

  /** Organizers see their own drafts; everyone else only sees published or cancelled events. */
  function loadVisible(eventId, user) {
    const event = store.getEvent(eventId);
    if (!event) throw notFound();
    const owner = user?.role === 'organizer' && user.id === event.organizerId;
    if (event.status === EventStatus.DRAFT && !owner) throw notFound();
    return { event, owner };
  }

  /** For changes: the event must exist and belong to this organizer. */
  function loadOwned(eventId, user) {
    const event = store.getEvent(eventId);
    if (!event) throw notFound();
    if (event.organizerId !== user.id) {
      // Hide other organizers' drafts completely; for published events say "not yours".
      if (event.status === EventStatus.DRAFT) throw notFound();
      throw new HttpError(403, 'FORBIDDEN', 'You can only manage your own events');
    }
    return event;
  }

  function tierInput(raw, eventId, index) {
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
      throw validationError(`tiers[${index}] must be an object`, { field: `tiers[${index}]` });
    }
    return createTicketTier({ id: newId(), eventId, name: raw.name, priceMinor: raw.priceMinor, capacity: raw.capacity });
  }

  function applyTierChanges(user, eventId, tierId, changes) {
    const event = loadOwned(eventId, user);
    const tier = store.getTier(tierId);
    if (!tier || tier.eventId !== event.id) throw new DomainError(ErrorCodes.NOT_FOUND, 'Ticket tier not found');
    for (const key of Object.keys(changes)) {
      if (!['name', 'priceMinor', 'capacity'].includes(key)) throw validationError(`${key} cannot be edited`, { field: key });
    }
    // Once people may have paid, the price is locked so everyone pays what was advertised.
    if (event.status !== EventStatus.DRAFT && changes.priceMinor !== undefined && changes.priceMinor !== tier.priceMinor) {
      throw new DomainError(ErrorCodes.INVALID_STATE, 'Prices cannot change after an event is published');
    }
    return tierView(store.saveTier(updateTicketTier(tier, changes)), { owner: true });
  }

  return {
    search(query) {
      return searchEvents(store.listEvents(), store.listTiers(), query, clock());
    },

    discover() {
      return discoverEvents(store.listEvents(), store.listTiers(), { now: clock() });
    },

    get(eventId, user) {
      const { event, owner } = loadVisible(eventId, user);
      return eventView(event, store.listTiers(event.id), { owner, now: clock() });
    },

    listMine(user) {
      return store.listEvents()
        .filter((e) => e.organizerId === user.id)
        .sort((a, b) => a.startsAt - b.startsAt)
        .map((e) => eventView(e, store.listTiers(e.id), { owner: true, now: clock() }));
    },

    /**
     * Create a draft event, optionally with its tiers. Everything is validated
     * before anything is saved, so a bad tier never leaves a half-created event.
     */
    create(user, body) {
      const id = newId();
      const event = createEvent({
        id, organizerId: user.id, title: body.title, description: body.description, venue: body.venue,
        city: body.city, category: body.category, startsAt: body.startsAt, endsAt: body.endsAt,
      });
      if (body.tiers !== undefined && !Array.isArray(body.tiers)) throw validationError('tiers must be an array', { field: 'tiers' });
      const tiers = (body.tiers ?? []).map((t, i) => tierInput(t, id, i));
      store.transaction(() => {
        store.saveEvent(event);
        tiers.forEach((t) => store.saveTier(t));
      });
      return eventView(event, tiers, { owner: true, now: clock() });
    },

    update(user, eventId, changes) {
      const event = loadOwned(eventId, user);
      const updated = store.saveEvent(updateEvent(event, changes));
      return eventView(updated, store.listTiers(eventId), { owner: true, now: clock() });
    },

    publish(user, eventId) {
      return store.transaction(() => {
        const event = loadOwned(eventId, user);
        const tiers = store.listTiers(eventId);
        const published = store.saveEvent(publishEvent(event, tiers, clock()));
        return eventView(published, tiers, { owner: true, now: clock() });
      });
    },

    addTier(user, eventId, body) {
      const event = loadOwned(eventId, user);
      if (event.status === EventStatus.CANCELLED) {
        throw new DomainError(ErrorCodes.INVALID_STATE, 'Cannot add tickets to a cancelled event');
      }
      return tierView(store.saveTier(tierInput(body, eventId, 0)), { owner: true });
    },

    updateTier(user, eventId, tierId, changes) {
      // In a transaction so a booking can't slip in between reading `sold` and saving a new capacity.
      return store.transaction(() => applyTierChanges(user, eventId, tierId, changes));
    },

    /** Used by the booking service so organizers only see bookings for their own events. */
    assertOwner(user, eventId) {
      loadOwned(eventId, user);
    },
  };
}
