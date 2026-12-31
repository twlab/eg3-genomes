import assert from 'node:assert/strict';
import test from 'node:test';
import { summary } from './health-report.mjs';

const report = results => summary({
  generatedAt: '2026-12-21T05:00:00Z', week: 15,
  coverage: [{ group: 'Hub files', selected: results.length, total: 10000 }], results,
});
const sample = {
  url: 'https://example.org/hub.json', kind: 'Hub', sources: ['hg38 / study'],
  status: 'error', reason: 'CORS', origin: 'https://one.example',
};

test('shows sampling and keeps errors for distinct hosts and origins separate', () => {
  const text = report([sample, sample, { ...sample, origin: 'https://two.example' },
    { ...sample, url: 'https://other.example/hub.json' }, { ...sample, status: 'ok' },
    { ...sample, status: 'deferred', reason: 'Budget' }, { ...sample, status: 'skipped', url: null },
    { ...sample, status: 'warning', reason: 'Timeout' }]);
  assert.match(text, /Hub files` \| 8 \| 10000/);
  assert.match(text, /1 passed · 4 errors · 1 warning · 1 skipped · 1 deferred/);
  assert.match(text, /example\.org` \| `CORS` \| `one\.example` \| 2/);
  assert.match(text, /two\.example/);
  assert.match(text, /other\.example/);
  assert.match(text, /hg38 \/ study/);
  assert.doesNotMatch(text, /https:|hub\.json/);
  assert.match(text, /catalog-health\.json/);
  assert.doesNotMatch(report([]), /by host/);
});

test('bounds output and prevents catalog labels from adding links and rows', () => {
  const sources = ['`|\\\n## [click](https://example.org/private) <img> ' + 'x'.repeat(5000)];
  const text = report(Array.from({ length: 101 }, (_, i) => ({ ...sample, reason: 'HTTP ' + i, sources })));
  assert.match(text, /81 more groups/);
  assert.doesNotMatch(text, /private|\n## \[click\]/);
  assert.ok(text.length < 10000);
  for (const row of text.split('\n').filter(line => line.includes('click'))) {
    assert.equal(row.split('|').length, 8);
  }
});
