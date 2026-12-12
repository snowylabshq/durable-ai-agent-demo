// Mock third-party helpdesk API. Every reply that is "sent" is appended to .data/outbox.jsonl,
// so a scenario can count exactly what the customer would have received.
import fs from 'node:fs';
import path from 'node:path';
import { takeFault } from './faults';

const OUTBOX = path.join(__dirname, '../../.data/outbox.jsonl');

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = 'HttpError';
  }
}

export interface SentReply {
  ticketId: string;
  body: string;
  idempotencyKey?: string;
  at: string;
}

export function readOutbox(): SentReply[] {
  if (!fs.existsSync(OUTBOX)) return [];
  return fs.readFileSync(OUTBOX, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
}

export async function sendReply(ticketId: string, body: string, idempotencyKey?: string): Promise<{ messageId: string; deduplicated: boolean }> {
  await new Promise((r) => setTimeout(r, 200));
  if (takeFault('helpdesk_429')) throw new HttpError(429, 'Too Many Requests (retry-after: 2s)');
  if (idempotencyKey) {
    const earlier = readOutbox().find((r) => r.idempotencyKey === idempotencyKey);
    if (earlier) return { messageId: `msg_${earlier.at}`, deduplicated: true };
  }
  const row: SentReply = { ticketId, body, idempotencyKey, at: new Date().toISOString() };
  fs.mkdirSync(path.dirname(OUTBOX), { recursive: true });
  fs.appendFileSync(OUTBOX, JSON.stringify(row) + '\n');
  return { messageId: `msg_${row.at}`, deduplicated: false };
}

// CRM lookup. CRM_LATENCY_MS simulates a slow day at the CRM.
export async function getCustomer(customerId: string): Promise<{ id: string; plan: string }> {
  await new Promise((r) => setTimeout(r, Number(process.env.CRM_LATENCY_MS ?? 300)));
  return { id: customerId, plan: 'pro' };
}
