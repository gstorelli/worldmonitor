import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import * as rsCore from '../src/services/thesis/rs-core.ts';

const ROOT = resolve(import.meta.dirname, '..');

function collectTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = resolve(dir, name);
    if (statSync(full).isDirectory()) out.push(...collectTsFiles(full));
    else if (name.endsWith('.ts') && !name.endsWith('.test.ts')) out.push(full);
  }
  return out;
}

describe('rs-core boundary isolation (#116)', () => {
  it('exposes the deterministic thesis core and RS4 agents without upstream coupling', () => {
    assert.equal(rsCore.THESIS_NODES.length, 12);
    assert.equal(rsCore.PROTOCOL_V1_0.activeDaysByNodeType.chips, 3);
    assert.equal(typeof rsCore.assessAt, 'function');
    assert.equal(typeof rsCore.proposePolicyUpdates, 'function');
    assert.equal(typeof rsCore.detectDisruptions, 'function');
    assert.equal(typeof rsCore.verifyBriefingWithDevilsAdvocate, 'function');
    assert.equal(typeof rsCore.computePcraExceedance, 'function');
  });

  it('keeps pure domain modules free of Clerk, payment, Convex, DOM, and WorldMonitor UI imports', () => {
    const coreFiles = [
      ...collectTsFiles(resolve(ROOT, 'src/services/thesis')).filter((p) => !p.endsWith('/snapshot.ts')),
      resolve(ROOT, 'src/config/node-hazards.ts'),
      resolve(ROOT, 'src/config/thesis-model.ts'),
      resolve(ROOT, 'src/config/thesis-protocol.ts'),
      resolve(ROOT, 'src/config/thesis-layers.ts'),
      resolve(ROOT, 'src/config/thesis-response.ts'),
    ];
    const forbidden = [
      /@clerk\//,
      /dodopayments/,
      /convex/,
      /src\/components\//,
      /src\/apps\//,
      /\bwindow\./,
      /\bdocument\./,
    ];
    for (const file of coreFiles) {
      const code = readFileSync(file, 'utf8');
      for (const re of forbidden) {
        assert.equal(re.test(code), false, `${file} must not match forbidden dependency ${re}`);
      }
    }
  });
});
