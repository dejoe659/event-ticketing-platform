import { createEvent, createTicketTier, publishEvent, reserveSeats } from '../../src/domain/index.js';
import { NOW, days } from './helpers.js';

/** A small catalogue of events with known answers for every search test. */
function make(id, fields, tierSpecs, { publish = true, publishedAt = NOW } = {}) {
  const event = createEvent({
    id, organizerId: 'org-1', venue: 'Main Hall', city: 'Lagos', category: 'tech', description: '',
    startsAt: days(10), endsAt: days(10.2), ...fields,
  });
  const tiers = tierSpecs.map(([name, priceMinor, capacity, sold = 0], i) => {
    let t = createTicketTier({ id: `${id}-t${i}`, eventId: id, name, priceMinor, capacity });
    if (sold) t = reserveSeats(t, sold);
    return t;
  });
  return { event: publish ? publishEvent(event, tiers, publishedAt) : event, tiers };
}

export function catalogue() {
  const items = [
    make('e-summit', { title: 'Lagos Tech Summit', description: 'AI and cloud talks', startsAt: days(30), endsAt: days(31) },
      [['Regular', 500_000, 100], ['VIP', 2_500_000, 10]], { publishedAt: days(-5) }),
    make('e-jazz', { title: 'Jazz Night', category: 'music', city: 'Abuja', venue: 'Café Lumière', startsAt: days(5), endsAt: days(5.2) },
      [['Standard', 300_000, 2, 2]], { publishedAt: days(-1) }),
    make('e-free', { title: 'Open Source Meetup', city: 'Enugu', startsAt: days(15), endsAt: days(15.1) },
      [['Free', 0, 50]], { publishedAt: days(-3) }),
    make('e-gospel', { title: 'Gospel Concert', category: 'religion', city: 'lagos', startsAt: days(60), endsAt: days(60.2) },
      [['Regular', 200_000, 500], ['Front Row', 1_000_000, 20]], { publishedAt: days(-10) }),
    make('e-draft', { title: 'Secret Tech Draft', startsAt: days(20), endsAt: days(21) }, [['Regular', 100_000, 10]], { publish: false }),
  ];
  // An event published earlier that has already started, so it is no longer discoverable.
  const past = make('e-past', { title: 'Old Tech Talk', startsAt: days(1), endsAt: days(1.1) }, [['Regular', 100_000, 10]]);
  items.push(past);
  return { events: items.map((i) => i.event), tiers: items.flatMap((i) => i.tiers), at: days(2) };
}
