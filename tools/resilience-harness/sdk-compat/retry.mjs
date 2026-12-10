// All HTTP is an injected in-memory fetch. No provider network or paid calls.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { performance } from 'node:perf_hooks';
import Anthropic from '@anthropic-ai/sdk';
import OpenAI from 'openai';

const require = createRequire(import.meta.url);
function installedVersion(name) {
  let directory = dirname(require.resolve(name));
  for (;;) {
    const manifest = join(directory, 'package.json');
    if (existsSync(manifest)) {
      const value = JSON.parse(readFileSync(manifest, 'utf8'));
      if (value.name === name) return value.version;
    }
    const parent = dirname(directory);
    assert.notEqual(parent, directory, 'SDK package manifest not found');
    directory = parent;
  }
}
const results = [];
for (const [name, SDK, version, packageName] of [
  ['anthropic-typescript', Anthropic, '1.20.0', '@anthropic-ai/sdk'],
  ['openai-typescript', OpenAI, '7.72.0', 'openai'],
]) {
  assert.equal(installedVersion(packageName), version);
  for (const stop of [false, true]) {
    let requests = 0;
    const fetch = async (url) => {
      assert.equal(new URL(url instanceof Request ? url.url : url).hostname, 'fixture.test');
      requests++;
      const headers = { 'content-type': 'application/json', 'retry-after': '1', 'retry-after-ms': '25' };
      if (stop) headers['x-should-retry'] = 'false';
      return new Response(JSON.stringify({ type: 'error', error: {
        type: 'rate_limit_error', code: 'synthetic_quota', message: 'synthetic quota exhausted',
      } }), { status: 429, headers });
    };
    const client = new SDK({ apiKey: 'synthetic-only', baseURL: 'https://fixture.test', maxRetries: 1, fetch });
    const started = performance.now();
    let status;
    try {
      if (name.startsWith('anthropic')) {
        await client.messages.create({ model: 'synthetic', max_tokens: 1, messages: [{ role: 'user', content: 'fixture' }] });
      } else {
        await client.chat.completions.create({ model: 'synthetic', messages: [{ role: 'user', content: 'fixture' }] });
      }
      assert.fail('fixture always rejects');
    } catch (error) {
      status = error.status;
      assert.equal(status, 429);
      assert.equal(error.headers.get('retry-after'), '1');
    }
    assert.equal(requests, stop ? 1 : 2);
    results.push({ client: name, version, x_should_retry_false: stop, requests,
      elapsed_ms: Math.round((performance.now() - started) * 1000) / 1000, status,
      transport: 'in-memory fetch; no network', retry_after_retained: true });
  }
}
console.log(JSON.stringify({ verdict: 'pass', runtime: process.version, results }));
