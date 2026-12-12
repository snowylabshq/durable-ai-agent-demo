export const TASK_QUEUE = 'support-agent';
export const TEMPORAL_ADDRESS = process.env.TEMPORAL_ADDRESS ?? 'localhost:7244';
export const workflowIdFor = (ticketId: string) => `ticket-${ticketId}`;
