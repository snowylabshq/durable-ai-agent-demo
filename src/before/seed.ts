// Run: npx tsx src/before/seed.ts            (fresh table, all tickets)
//      npx tsx src/before/seed.ts T-1001 T-1002   (only these tickets; with --add the table is kept)
import { db } from './db';
import { SEED_TICKETS } from '../shared/types';

const args = process.argv.slice(2);
const add = args.includes('--add');
const ids = args.filter((a) => a !== '--add');
if (!add) db.exec('DELETE FROM tickets');
const tickets = ids.length ? SEED_TICKETS.filter((t) => ids.includes(t.id)) : SEED_TICKETS;
const insert = db.prepare('INSERT INTO tickets (id, customer_id, subject, body, updated_at) VALUES (?, ?, ?, ?, ?)');
for (const t of tickets) insert.run(t.id, t.customerId, t.subject, t.body, new Date().toISOString());
console.log(`seeded ${tickets.map((t) => t.id).join(', ')}`);
