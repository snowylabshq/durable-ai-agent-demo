// Repeatable failure injection, shared across processes through a small JSON file.
//   npx tsx src/shared/faults.ts llm_hang=1 helpdesk_429=3
// Each fault is a counter: the next N calls that check it fail, then it is used up.
import fs from 'node:fs';
import path from 'node:path';

const FILE = path.join(__dirname, '../../.data/faults.json');
export type Fault = 'llm_hang' | 'llm_bad_json' | 'helpdesk_429';

function read(): Record<string, number> {
  try {
    return JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch {
    return {};
  }
}

export function takeFault(name: Fault): boolean {
  const state = read();
  if (!state[name] || state[name] <= 0) return false;
  state[name] -= 1;
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(state));
  return true;
}

export function setFaults(values: Record<string, number>): void {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(values));
}

if (require.main === module) {
  const values: Record<string, number> = {};
  for (const arg of process.argv.slice(2)) {
    const [k, v] = arg.split('=');
    values[k] = Number(v);
  }
  setFaults(values);
  console.log('faults set:', values);
}
