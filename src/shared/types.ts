export type Category = 'billing' | 'account' | 'bug' | 'how_to' | 'cancellation';
export const CATEGORIES: Category[] = ['billing', 'account', 'bug', 'how_to', 'cancellation'];

export interface Ticket {
  id: string;
  customerId: string;
  subject: string;
  body: string;
}

export interface Classification {
  category: Category;
  urgency: 'low' | 'normal' | 'high';
}

// Fictional tickets. No real customer data anywhere in this repo.
export const SEED_TICKETS: Ticket[] = [
  { id: 'T-1001', customerId: 'cus_001', subject: 'Charged twice', body: 'I was charged twice for December. Can you refund one of them?' },
  { id: 'T-1002', customerId: 'cus_002', subject: 'Export', body: 'How do I export all my projects to CSV?' },
  { id: 'T-1003', customerId: 'cus_003', subject: 'Logged out', body: 'The app logs me out every hour since the last update.' },
  { id: 'T-1004', customerId: 'cus_004', subject: 'Cancel', body: 'Please cancel my subscription at the end of this month.' },
  { id: 'T-1005', customerId: 'cus_005', subject: 'API 500', body: 'POST /v1/orders returns 500 for about a third of our calls.' },
  { id: 'T-1006', customerId: 'cus_006', subject: 'Invoice address', body: 'Can you put our new company address on the next invoice?' },
  { id: 'T-1007', customerId: 'cus_007', subject: 'Webhooks', body: 'How do I see which webhooks failed yesterday?' },
  { id: 'T-1008', customerId: 'cus_008', subject: 'Seats', body: 'We need 5 more seats on our team plan.' },
];
