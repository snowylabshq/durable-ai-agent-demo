// "After": every side effect is an activity. Temporal retries each one on its own policy.
import fs from 'node:fs';
import path from 'node:path';
import { ApplicationFailure, Context } from '@temporalio/activity';
import { complete } from '../shared/mock-llm';
import { sendReply as helpdeskSend, getCustomer, HttpError } from '../shared/mock-helpdesk';
import { CATEGORIES, type Classification, type Ticket } from '../shared/types';

// Model output is validated, not trusted. A fenced or malformed answer is a retryable failure, not a silent default.
const attempt = () => `attempt ${Context.current().info.attempt}`;

export function parseClassification(raw: string): Classification {
  const text = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '').trim();
  let parsed: Partial<Classification>;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw ApplicationFailure.retryable(`model returned non-JSON: ${raw.slice(0, 80)}`, 'InvalidModelOutput');
  }
  if (!parsed.category || !CATEGORIES.includes(parsed.category)) {
    throw ApplicationFailure.retryable(`unknown category: ${String(parsed.category)}`, 'InvalidModelOutput');
  }
  return { category: parsed.category, urgency: parsed.urgency ?? 'normal' };
}

export async function classifyTicket(ticket: Ticket): Promise<Classification> {
  // cancellationSignal fires when the activity's startToCloseTimeout passes, so a hung call is abandoned and retried.
  const raw = await complete('classify', ticket, Context.current().cancellationSignal);
  if (raw.trim().startsWith('```')) console.log(`classifyTicket ${ticket.id} ${attempt()}: model wrapped its JSON in a markdown fence; stripped, then validated`);
  try {
    return parseClassification(raw);
  } catch (err) {
    console.log(`classifyTicket ${ticket.id} ${attempt()}: invalid model output, will retry`);
    throw err;
  }
}

export async function draftReply(ticket: Ticket, c: Classification): Promise<string> {
  const draft = await complete('draft', ticket, Context.current().cancellationSignal);
  return `[${c.category}] ${draft}`;
}

export async function sendReply(input: { ticketId: string; customerId: string; body: string; idempotencyKey: string }): Promise<{ messageId: string; deduplicated: boolean }> {
  const customer = await getCustomer(input.customerId);
  try {
    // Same idempotency key on every attempt: a retry after a crash can't send the reply twice.
    return await helpdeskSend(input.ticketId, `${input.body} [plan=${customer.plan}]`, input.idempotencyKey);
  } catch (err) {
    if (err instanceof HttpError && err.status !== 429 && err.status < 500) {
      // A 4xx other than 429 won't fix itself: fail fast, don't retry.
      throw ApplicationFailure.nonRetryable(err.message, 'RejectedByHelpdesk');
    }
    console.log(`sendReply ${input.ticketId} ${attempt()}: ${(err as Error).message}, will retry`);
    throw err; // 429 and 5xx: retried by the activity's retry policy
  }
}

const ONCALL = path.join(__dirname, '../../.data/oncall.jsonl');
export async function notifyOnCall(input: { ticketId: string; reason: string }): Promise<void> {
  fs.mkdirSync(path.dirname(ONCALL), { recursive: true });
  fs.appendFileSync(ONCALL, JSON.stringify({ ...input, at: new Date().toISOString() }) + '\n');
  console.log(`on-call notified: ${input.ticketId}: ${input.reason}`);
}
