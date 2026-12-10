// Phrases the voice parser could not handle are kept locally so they can become tests and rules.
import { mkdirSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';

export function logMiss(dataDir, text, kind, reply) {
  try {
    mkdirSync(dataDir, { recursive: true });
    appendFileSync(join(dataDir, 'missed-voice.jsonl'), JSON.stringify({ t: new Date().toISOString(), text, kind, reply }) + '\n');
  } catch { /* logging must never break a request */ }
}
