# Snowy Labs demo system: support-ticket agent, before and after

A small support agent built twice, so we can break it on purpose:

1. **Classify** the ticket with an LLM call and **draft** a reply.
2. **Wait** for a human to approve the draft.
3. **Send** the reply through a third-party helpdesk API.

- `src/before/`: the fragile version. A cron-style loop over status flags in SQLite. Every failure mode in the sample report is in `src/before/cron.ts`.
- `src/after/`: the same flow on Temporal. One workflow per ticket, activities with timeouts and retry policies, approval as a signal with a reminder and an expiry, idempotent sends.
- `src/shared/`: mocks. The LLM, the helpdesk API and the CRM are fakes. **No real keys, no network calls, no client or employer code or data.** Tickets are fictional.

Public sample report built from this repo: https://snowylabshq.com/sample-report

## Run it
Node 22+ (tested on Node 26). Temporal CLI for the after version.

```bash
npm install
npx tsx scripts/before-scenario.ts            # ~90 s, writes nothing outside .data/
temporal server start-dev --port 7244 --ui-port 8244 --db-filename .data/temporal.db
npx tsx scripts/after-scenario.ts             # ~3 min; event histories at http://localhost:8244
```

## Fault injection
Faults are counters in `.data/faults.json`: the next N calls that check a fault fail, then it is used up.

| Fault | Effect |
|---|---|
| `llm_hang` | the model accepts the call and never answers |
| `llm_bad_json` | the model wraps its JSON in a markdown fence |
| `helpdesk_429` | the helpdesk answers 429 Too Many Requests |
| `CRM_LATENCY_MS` env | slows the CRM lookup (default 300 ms) |

Set them by hand with `npx tsx src/shared/faults.ts llm_hang=1 helpdesk_429=3`.

## Recorded runs (2026-12-12)
- `runs/before.log`: 8 tickets, one of each fault plus one `kill -9` of the cron process. 1 of 8 tickets came out right.
- `runs/after.log` + `runs/after-worker.log`: the same faults plus 6 `kill -9` of the worker. 8 of 8 tickets answered once, with the right category.

The faults were injected on purpose, one of each. The runs show what each failure does, not how often it happens.

## Who built this
[Snowy Labs](https://snowylabshq.com/?utm_source=github&utm_medium=repo&utm_campaign=demo) builds AI agents and backend workflows on Temporal that are built to recover from production failures. If your agent fails in the ways this demo shows, tell us what breaks: [book a 30-minute call](https://cal.com/snowylabs/intro?utm_source=github&utm_medium=repo&utm_campaign=demo).

MIT licensed. See [LICENSE](LICENSE).
