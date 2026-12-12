import { Client, Connection } from '@temporalio/client';
import { TEMPORAL_ADDRESS } from './shared';

export async function getClient(): Promise<Client> {
  const connection = await Connection.connect({ address: TEMPORAL_ADDRESS });
  return new Client({ connection, namespace: 'default' });
}
