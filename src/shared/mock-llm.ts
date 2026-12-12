// Mock LLM. No network, no keys. Latency and failures are simulated.
import { takeFault } from './faults';
import type { Ticket } from './types';

const LATENCY_MS = Number(process.env.LLM_LATENCY_MS ?? 1500);

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      reject(new Error('aborted'));
    });
  });
}

function pickCategory(t: Ticket): string {
  const text = `${t.subject} ${t.body}`.toLowerCase();
  if (/charge|refund|invoice/.test(text)) return 'billing';
  if (/cancel/.test(text)) return 'cancellation';
  if (/500|error|logs me out|crash/.test(text)) return 'bug';
  if (/how do i|export/.test(text)) return 'how_to';
  return 'account';
}

// Returns the raw model text, like a real chat completion would.
export async function complete(kind: 'classify' | 'draft', ticket: Ticket, signal?: AbortSignal): Promise<string> {
  if (takeFault('llm_hang')) {
    // The provider accepts the request and never answers. Without a timeout, the caller waits forever.
    await new Promise<never>((_, reject) => signal?.addEventListener('abort', () => reject(new Error('aborted'))));
  }
  await wait(LATENCY_MS, signal);
  if (kind === 'classify') {
    const json = JSON.stringify({ category: pickCategory(ticket), urgency: /500|twice/.test(ticket.body) ? 'high' : 'normal' });
    // Models sometimes wrap JSON in a markdown fence even when told not to.
    return takeFault('llm_bad_json') ? '```json\n' + json + '\n```' : json;
  }
  return `Hi, thanks for reaching out about "${ticket.subject}". We're on it and will follow up shortly. (draft for ${ticket.id})`;
}
