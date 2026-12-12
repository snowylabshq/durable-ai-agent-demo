// Prints what the table says versus what the customer actually received.
import { db, type TicketRow } from './db';
import { readOutbox } from '../shared/mock-helpdesk';

const sent = readOutbox();
const rows = db.prepare('SELECT * FROM tickets ORDER BY id').all() as unknown as TicketRow[];
console.log('ticket  | status in DB       | category     | replies received');
for (const r of rows) {
  const n = sent.filter((s) => s.ticketId === r.id).length;
  console.log(`${r.id.padEnd(7)} | ${r.status.padEnd(18)} | ${(r.category ?? '-').padEnd(12)} | ${n}`);
}
