// Build 2 terminal demo: run with `npm run demo:search`.
// Builds a small in-memory catalogue and shows search, filters, sorting and discovery.
import {
  createEvent, createTicketTier, publishEvent, reserveSeats, searchEvents, discoverEvents, formatNaira, DomainError,
} from '../src/domain/index.js';

const now = new Date();
const inDays = (d) => new Date(now.getTime() + d * 86_400_000);
const events = [];
const tiers = [];

function add(id, fields, tierSpecs) {
  const ev = createEvent({ id, organizerId: 'org-1', venue: 'Main Hall', city: 'Lagos', category: 'tech',
    startsAt: inDays(fields.inDays), endsAt: inDays(fields.inDays + 0.2), ...fields });
  const own = tierSpecs.map(([name, priceMinor, capacity, sold = 0], i) => {
    let t = createTicketTier({ id: `${id}-t${i}`, eventId: id, name, priceMinor, capacity });
    return sold ? reserveSeats(t, sold) : t;
  });
  events.push(publishEvent(ev, own, now));
  tiers.push(...own);
}

add('e1', { title: 'Lagos Tech Summit', description: 'AI and cloud talks', inDays: 30 }, [['Regular', 500_000, 100], ['VIP', 2_500_000, 10]]);
add('e2', { title: 'Jazz Night', category: 'music', city: 'Abuja', venue: 'Café Lumière', inDays: 5 }, [['Standard', 300_000, 2, 2]]);
add('e3', { title: 'Open Source Meetup', city: 'Enugu', inDays: 15 }, [['Free', 0, 50]]);
add('e4', { title: 'Gospel Concert', category: 'religion', inDays: 60 }, [['Regular', 200_000, 500], ['Front Row', 1_000_000, 20]]);

const price = (s) => (s.minPriceMinor === 0 ? 'Free' : `from ${formatNaira(s.minPriceMinor)}`);
function show(label, query) {
  console.log(`\n== ${label}  ${JSON.stringify(query)}`);
  try {
    const r = searchEvents(events, tiers, query, now);
    if (r.items.length === 0) console.log('   (no results)');
    for (const s of r.items) {
      console.log(`   ${s.title.padEnd(20)} ${s.city.padEnd(7)} ${s.category.padEnd(9)} ${price(s).padEnd(22)} ${s.soldOut ? 'SOLD OUT' : `${s.availableSeats} left`}`);
    }
    console.log(`   page ${r.page}/${r.totalPages}, ${r.total} result(s)`);
  } catch (err) {
    if (!(err instanceof DomainError)) throw err;
    console.log(`   Rejected: ${err.code} - ${err.message}`);
  }
}

show('All upcoming events (soonest first)', {});
show('Text search, accents ignored', { q: 'cafe' });
show('Tech events in Lagos', { category: 'tech', city: 'lagos' });
show('Cheapest first', { sort: 'price_asc' });
show('Under NGN 3,000 with seats left', { maxPriceMinor: 300_000, availableOnly: true });
show('Page 2 with 3 per page', { pageSize: 3, page: 2 });
show('Invalid sort is rejected', { sort: 'random' });

const d = discoverEvents(events, tiers, { now, upcomingLimit: 2 });
console.log('\n== Discovery (landing page data)');
console.log(`   Next up: ${d.upcoming.map((s) => s.title).join(', ')}`);
console.log(`   Categories: ${d.categories.map((c) => `${c.value} (${c.count})`).join(', ')}`);
console.log(`   Cities: ${d.cities.map((c) => `${c.value} (${c.count})`).join(', ')}`);
