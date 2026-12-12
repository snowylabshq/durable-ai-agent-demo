// "Before": ticket state lives in status flags on a table.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const FILE = path.join(__dirname, '../../.data/before.db');
fs.mkdirSync(path.dirname(FILE), { recursive: true });

export const db = new DatabaseSync(FILE);
db.exec(`PRAGMA busy_timeout = 5000;
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS tickets (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',  -- new | classifying | awaiting_approval | sending | done | error
  category TEXT,
  draft TEXT,
  approved INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT
)`);

export interface TicketRow {
  id: string;
  customer_id: string;
  subject: string;
  body: string;
  status: string;
  category: string | null;
  draft: string | null;
  approved: number;
  updated_at: string | null;
}

export function setStatus(id: string, status: string, extra: Partial<Pick<TicketRow, 'category' | 'draft'>> = {}): void {
  db.prepare(`UPDATE tickets SET status = ?, category = COALESCE(?, category), draft = COALESCE(?, draft), updated_at = ? WHERE id = ?`).run(
    status,
    extra.category ?? null,
    extra.draft ?? null,
    new Date().toISOString(),
    id,
  );
}
