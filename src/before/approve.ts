// The support lead approves a draft by flipping a flag. Run: npx tsx src/before/approve.ts T-1001 [T-1002 ...]
import { db } from './db';
for (const id of process.argv.slice(2)) {
  db.prepare('UPDATE tickets SET approved = 1 WHERE id = ?').run(id);
  console.log(`approved ${id}`);
}
