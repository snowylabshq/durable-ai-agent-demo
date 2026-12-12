// "Before": the support agent as a cron-style loop over status flags.
// This file is deliberately fragile. Every problem in it is one the sample report ranks.
// Run: npx tsx src/before/cron.ts
import { db, setStatus, type TicketRow } from './db';
import { complete } from '../shared/mock-llm';
import { sendReply, getCustomer } from '../shared/mock-helpdesk';

const TICK_MS = 1000;
const who = `cron[${process.pid}]`;

async function classifyNewTickets(): Promise<void> {
  // One ticket per tick, to stay under the model provider's rate limit.
  const rows = db.prepare(`SELECT * FROM tickets WHERE status = 'new' ORDER BY id LIMIT 1`).all() as unknown as TicketRow[];
  for (const t of rows) {
    setStatus(t.id, 'classifying');
    console.log(`${who} ${t.id} classifying`);
    try {
      // No timeout: if the model never answers, this await never returns and the ticket stays 'classifying'.
      const raw = await complete('classify', { id: t.id, customerId: t.customer_id, subject: t.subject, body: t.body });
      let category = 'account';
      try {
        category = JSON.parse(raw).category;
      } catch {
        // Model output that isn't clean JSON falls back to a default category, silently.
      }
      const draft = await complete('draft', { id: t.id, customerId: t.customer_id, subject: t.subject, body: t.body });
      setStatus(t.id, 'awaiting_approval', { category, draft });
      console.log(`${who} ${t.id} awaiting_approval (category=${category})`);
    } catch (err) {
      // Logged, never retried, never alerted.
      console.log(`${who} ${t.id} classify failed: ${(err as Error).message}`);
      setStatus(t.id, 'error');
    }
  }
}

async function sendApprovedReplies(): Promise<void> {
  // Polls the table every tick for tickets a human has approved. No timeout, no reminder if nobody approves.
  const rows = db.prepare(`SELECT * FROM tickets WHERE status = 'awaiting_approval' AND approved = 1 ORDER BY id`).all() as unknown as TicketRow[];
  for (const t of rows) {
    // Await between SELECT and UPDATE: if this takes longer than a tick, the next tick (or a second instance) picks the same row.
    const customer = await getCustomer(t.customer_id);
    setStatus(t.id, 'sending');
    try {
      await sendReply(t.id, `${t.draft} [plan=${customer.plan}]`);
      console.log(`${who} ${t.id} reply sent`);
    } catch (err) {
      // A 429 lands here. It is logged and swallowed.
      console.log(`${who} ${t.id} send failed: ${(err as Error).message}`);
    }
    setStatus(t.id, 'done'); // marked done whether or not the reply went out
  }
}

setInterval(() => {
  // No overlap guard and no row lock: a slow tick and the next one run at the same time.
  void classifyNewTickets();
  void sendApprovedReplies();
}, TICK_MS);
console.log(`${who} started`);
