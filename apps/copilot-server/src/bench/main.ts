/** `pnpm --filter @shatteredarchive/copilot-server bench:suggest [--model <name>] [--url <ollama>] [--out <file.jsonl>]`: scores the local model. */
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { createOllamaClient } from '../models/ollama.js';
import { runBench } from './run.js';
import { SCENARIOS } from './scenarios.js';
import { summary } from './score.js';

const { values } = parseArgs({
  options: {
    model: { type: 'string', default: 'gemma4:12b' },
    url: { type: 'string', default: 'http://localhost:41434' },
    out: { type: 'string' },
  },
});

const results = await runBench({
  model: createOllamaClient({ baseUrl: values.url, models: { watcher: values.model, agent: values.model }, timeoutMs: 180_000 }),
  scenarios: SCENARIOS,
  onResult: (r) => console.log(`${r.verdict.padEnd(7)} ${r.id.padEnd(22)} ${String(r.ms).padStart(6)} ms  ${r.command ?? `(${r.note})`}`),
});
console.log(summary(results).join('\n'));
if (values.out !== undefined) writeFileSync(values.out, `${results.map((r) => JSON.stringify(r)).join('\n')}\n`);
