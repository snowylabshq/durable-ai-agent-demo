import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const ROOT = path.join(__dirname, '..');
export const DATA = path.join(ROOT, '.data');
// Run scripts as `node --import tsx` so SIGKILL hits the real process, not a wrapper.
const NODE_ARGS = ['--import', 'tsx'];

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function log(line: string): void {
  console.log(`${new Date().toISOString().slice(11, 19)}  ${line}`);
}

// With logFile, output goes straight to a file descriptor, so nothing is lost when the process is SIGKILLed.
export function startProc(script: string, env: Record<string, string> = {}, logFile?: string): ChildProcess {
  if (logFile) {
    const fd = fs.openSync(logFile, 'a');
    return spawn(process.execPath, [...NODE_ARGS, script], { cwd: ROOT, env: { ...process.env, ...env }, stdio: ['ignore', fd, fd] });
  }
  const child = spawn(process.execPath, [...NODE_ARGS, script], { cwd: ROOT, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  const tag = path.basename(script, '.ts');
  const onData = (buf: Buffer) => {
    for (const l of buf.toString().split('\n')) {
      if (l.trim() && !l.includes('[INFO]') && !/^\s|^}/.test(l)) log(`  [${tag}] ${l.trim()}`);
    }
  };
  child.stdout!.on('data', onData);
  child.stderr!.on('data', onData);
  return child;
}

export async function runOnce(script: string, args: string[] = []): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [...NODE_ARGS, script, ...args], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (b) => (out += b));
    child.stderr.on('data', (b) => (out += b));
    child.on('exit', (code) => (code === 0 ? resolve(out.trim()) : reject(new Error(out))));
  });
}

export function kill9(child: ChildProcess): Promise<void> {
  return new Promise((resolve) => {
    child.once('exit', () => resolve());
    child.kill('SIGKILL');
  });
}

export async function waitFor(check: () => boolean | Promise<boolean>, timeoutMs: number, what: string): Promise<void> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (await check()) return;
    await sleep(200);
  }
  throw new Error(`timed out waiting for: ${what}`);
}

export function resetFiles(names: string[]): void {
  for (const n of names) fs.rmSync(path.join(DATA, n), { force: true });
}
