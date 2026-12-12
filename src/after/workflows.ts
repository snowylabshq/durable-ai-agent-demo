// "After": the same support agent as one durable Temporal workflow per ticket.
import type { Duration } from '@temporalio/common';
import { condition, defineQuery, defineSignal, proxyActivities, setHandler, workflowInfo } from '@temporalio/workflow';
import type * as activities from './activities';
import type { Classification, Ticket } from '../shared/types';

// LLM calls: a hung or failed call is abandoned after 20s and retried with backoff.
const { classifyTicket, draftReply } = proxyActivities<typeof activities>({
  startToCloseTimeout: '20 seconds',
  retry: { initialInterval: '2 seconds', backoffCoefficient: 2, maximumInterval: '1 minute', maximumAttempts: 5 },
});

// Third-party API: 429s and 5xx are retried with backoff for up to ~1h; other 4xx fail fast.
const { sendReply } = proxyActivities<typeof activities>({
  startToCloseTimeout: '15 seconds',
  retry: {
    initialInterval: '2 seconds',
    backoffCoefficient: 2,
    maximumInterval: '5 minutes',
    maximumAttempts: 20,
    nonRetryableErrorTypes: ['RejectedByHelpdesk'],
  },
});

const { notifyOnCall } = proxyActivities<typeof activities>({
  startToCloseTimeout: '10 seconds',
  retry: { maximumAttempts: 10 },
});

export interface Decision {
  kind: 'approved' | 'rejected';
  by: string;
  editedReply?: string;
  reason?: string;
}
export const approveSignal = defineSignal<[{ by: string; editedReply?: string }]>('approve');
export const rejectSignal = defineSignal<[{ by: string; reason: string }]>('reject');

export interface TicketState {
  ticketId: string;
  step: 'classifying' | 'drafting' | 'awaiting_approval' | 'sending' | 'done' | 'rejected' | 'expired';
  classification?: Classification;
  draft?: string;
  decision?: Decision;
  messageId?: string;
  reminded: boolean;
}
export const statusQuery = defineQuery<TicketState>('status');

export interface SupportTicketInput {
  ticket: Ticket;
  remindAfter?: Duration; // e.g. '4 hours' in production; seconds in the demo
  expireAfter?: Duration; // e.g. '3 days'
}

export async function supportTicketWorkflow(input: SupportTicketInput): Promise<TicketState> {
  const { ticket } = input;
  const state: TicketState = { ticketId: ticket.id, step: 'classifying', reminded: false };
  setHandler(statusQuery, () => state);
  setHandler(approveSignal, ({ by, editedReply }) => {
    state.decision ??= { kind: 'approved', by, editedReply };
  });
  setHandler(rejectSignal, ({ by, reason }) => {
    state.decision ??= { kind: 'rejected', by, reason };
  });

  state.classification = await classifyTicket(ticket);
  state.step = 'drafting';
  state.draft = await draftReply(ticket, state.classification);

  // Human in the loop: the workflow waits for a signal. No polling, no status flag.
  state.step = 'awaiting_approval';
  if (!(await condition(() => state.decision !== undefined, input.remindAfter ?? '4 hours'))) {
    state.reminded = true;
    await notifyOnCall({ ticketId: ticket.id, reason: `draft waiting for approval longer than ${input.remindAfter ?? '4 hours'}` });
    if (!(await condition(() => state.decision !== undefined, input.expireAfter ?? '3 days'))) {
      state.step = 'expired';
      await notifyOnCall({ ticketId: ticket.id, reason: 'approval expired: reply not sent, ticket needs a human' });
      return state;
    }
  }
  if (state.decision!.kind === 'rejected') {
    state.step = 'rejected';
    return state;
  }

  state.step = 'sending';
  const sent = await sendReply({
    ticketId: ticket.id,
    customerId: ticket.customerId,
    body: state.decision!.editedReply ?? state.draft,
    idempotencyKey: workflowInfo().workflowId,
  });
  state.messageId = sent.messageId;
  state.step = 'done';
  return state;
}
